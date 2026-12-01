package dev.jennyai;

import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import org.slf4j.Logger;

import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

/**
 * Morph do Pleasure Horizons por comando.
 *
 * O PH guarda o morph no componente do jogador e expõe um gerenciador estático.
 * Como o JAR publicado é remapeado para intermediary, os nomes das classes e dos
 * métodos mudam entre versões; por isso localizamos os métodos pela forma
 * (estático, quantidade/tipo dos parâmetros e retorno) em vez de citar classes
 * do Minecraft no código. O nome obfuscado conhecido entra apenas como preferência
 * quando há mais de um candidato com a mesma forma.
 */
public final class PleasureHorizonsMorph {
    public enum Result { OK, UNKNOWN_ID, NOT_MORPHED, UNAVAILABLE, FAILED }

    private static final String[] MORPH_MANAGER_CLASSES = {
            "com.sandymandy.pleasurehorizons.dt",
            "com.sandymandy.pleasurehorizons.PlayerMorphManager"
    };
    private static final String[] WORLD_DATA_CLASSES = {
            "com.sandymandy.pleasurehorizons.dw",
            "com.sandymandy.pleasurehorizons.WorldDataManager"
    };

    private final Logger log;
    private final String[] managerClasses;
    private final String[] worldDataClasses;
    private final List<Method> morphCandidates = new ArrayList<>();
    private final List<Method> unmorphCandidates = new ArrayList<>();
    private final List<Method> currentCandidates = new ArrayList<>();
    private final List<Method> availableCandidates = new ArrayList<>();
    private boolean probed;
    private boolean warned;

    public PleasureHorizonsMorph(Logger log) {
        this(log, MORPH_MANAGER_CLASSES, WORLD_DATA_CLASSES);
    }

    PleasureHorizonsMorph(Logger log, String[] managerClasses, String[] worldDataClasses) {
        this.log = log;
        this.managerClasses = managerClasses;
        this.worldDataClasses = worldDataClasses;
    }

    /** true quando o morph e o desfazer foram encontrados. */
    public synchronized boolean isAvailable() {
        probe();
        return !morphCandidates.isEmpty() && !unmorphCandidates.isEmpty();
    }

    /** ID atual do morph, ou string vazia quando o jogador está normal. */
    public synchronized String currentId(ServerPlayer player) {
        return currentIdInternal(player);
    }

    /** Aplica um morph; o ID é conferido contra a lista do mundo quando ela existe. */
    public synchronized Result morph(ServerPlayer player, String requestedId) {
        return morphInternal(player, player.serverLevel(), requestedId);
    }

    /** Desfaz o morph do jogador. */
    public synchronized Result unmorph(ServerPlayer player) {
        return unmorphInternal(player);
    }

    /** IDs de morph que o mundo atual conhece, em ordem alfabética. */
    public synchronized List<String> availableIds(ServerLevel level) {
        return availableIdsInternal(level);
    }

    synchronized String currentIdInternal(Object player) {
        probe();
        Method method = pickOne(currentCandidates, player, "a");
        if (method == null) return null;
        try {
            Object value = method.invoke(null, player);
            return value instanceof String id ? id : null;
        } catch (ReflectiveOperationException | RuntimeException e) {
            warnOnce("ler o morph atual", e);
            return null;
        }
    }

    synchronized Result morphInternal(Object player, Object level, String requestedId) {
        probe();
        Method method = pickMorph(morphCandidates, player);
        if (method == null) return Result.UNAVAILABLE;

        String id = requestedId == null ? "" : requestedId.trim();
        if (id.isEmpty()) return Result.UNKNOWN_ID;

        List<String> available = availableIdsInternal(level);
        if (!available.isEmpty()) {
            String requested = id;
            String match = available.stream()
                    .filter(candidate -> candidate.equalsIgnoreCase(requested))
                    .findFirst().orElse(null);
            if (match == null) return Result.UNKNOWN_ID;
            id = match;
        }

        try {
            method.invoke(null, player, id);
            return Result.OK;
        } catch (ReflectiveOperationException | RuntimeException e) {
            warnOnce("aplicar o morph", e);
            return Result.FAILED;
        }
    }

    synchronized Result unmorphInternal(Object player) {
        probe();
        Method method = pickOne(unmorphCandidates, player, "d");
        if (method == null) return Result.UNAVAILABLE;

        String current = currentIdInternal(player);
        if (current != null && current.isEmpty()) return Result.NOT_MORPHED;

        try {
            method.invoke(null, player);
            return Result.OK;
        } catch (ReflectiveOperationException | RuntimeException e) {
            warnOnce("remover o morph", e);
            return Result.FAILED;
        }
    }

    synchronized List<String> availableIdsInternal(Object level) {
        probe();
        if (level == null) return List.of();
        Method method = pickOne(availableCandidates, level, "b");
        if (method == null) return List.of();
        try {
            Object value = method.invoke(null, level);
            if (!(value instanceof Collection<?> collection)) return List.of();
            List<String> ids = new ArrayList<>();
            for (Object element : collection) {
                if (element instanceof String id && !id.isBlank()) ids.add(id);
            }
            ids.sort(String.CASE_INSENSITIVE_ORDER);
            return ids;
        } catch (ReflectiveOperationException | RuntimeException e) {
            warnOnce("listar os morphs", e);
            return List.of();
        }
    }

    private void probe() {
        if (probed) return;
        probed = true;

        Class<?> manager = findClass(managerClasses);
        if (manager != null) {
            try {
                for (Method method : manager.getDeclaredMethods()) {
                    if (!Modifier.isStatic(method.getModifiers())) continue;
                    Class<?>[] params = method.getParameterTypes();
                    if (params.length == 2 && params[1] == String.class
                            && method.getReturnType() == void.class) {
                        morphCandidates.add(method);
                    } else if (params.length == 1 && method.getReturnType() == String.class) {
                        currentCandidates.add(method);
                    } else if (params.length == 1 && method.getReturnType() == void.class) {
                        unmorphCandidates.add(method);
                    }
                }
            } catch (RuntimeException | LinkageError e) {
                warnOnce("inspecionar o gerenciador de morph", e);
            }
        }

        Class<?> worldData = findClass(worldDataClasses);
        if (worldData != null) {
            try {
                for (Method method : worldData.getDeclaredMethods()) {
                    if (!Modifier.isStatic(method.getModifiers())) continue;
                    if (method.getParameterCount() != 1) continue;
                    if (!Collection.class.isAssignableFrom(method.getReturnType())) continue;
                    availableCandidates.add(method);
                }
            } catch (RuntimeException | LinkageError e) {
                warnOnce("inspecionar os dados de morph do mundo", e);
            }
        }

        if (morphCandidates.isEmpty() || unmorphCandidates.isEmpty()) {
            log.info("[jennyai] morph do Pleasure Horizons indisponível nesta versão.");
        } else {
            log.info("[jennyai] morph do Pleasure Horizons disponível ({} métodos candidatos).",
                    morphCandidates.size());
        }
    }

    private static Class<?> findClass(String[] names) {
        for (String name : names) {
            try {
                return Class.forName(name, false, PleasureHorizonsMorph.class.getClassLoader());
            } catch (ClassNotFoundException | LinkageError ignored) {
                // tenta o próximo nome
            }
        }
        return null;
    }

    private static Method pickMorph(List<Method> candidates, Object player) {
        Method fallback = null;
        for (Method candidate : candidates) {
            Class<?>[] params = candidate.getParameterTypes();
            if (params.length != 2 || !params[0].isInstance(player) || params[1] != String.class) continue;
            if ("a".equals(candidate.getName())) return candidate;
            if (fallback == null) fallback = candidate;
        }
        return fallback;
    }

    private static Method pickOne(List<Method> candidates, Object argument, String preferredName) {
        Method fallback = null;
        for (Method candidate : candidates) {
            Class<?>[] params = candidate.getParameterTypes();
            if (params.length != 1 || !params[0].isInstance(argument)) continue;
            if (preferredName.equals(candidate.getName())) return candidate;
            if (fallback == null) fallback = candidate;
        }
        return fallback;
    }

    private void warnOnce(String action, Throwable error) {
        if (warned) return;
        warned = true;
        log.warn("[jennyai] falha ao {} por reflexão: {}", action, error.toString());
    }
}
