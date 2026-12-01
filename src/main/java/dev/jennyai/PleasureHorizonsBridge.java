package dev.jennyai;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Adaptador entre o jennyai e o Pleasure Horizons 0.8.2. Todo o contato com as classes ofuscadas do outro mod
 * fica AQUI, por reflexão, sem nenhum import dele. Se a verificação inicial falhar (por exemplo, depois de uma
 * atualização do Pleasure Horizons), só as animações ficam indisponíveis: a conversa continua normal.
 *
 * O adaptador localiza duas coisas pela FORMA delas, não pelo nome ofuscado:
 *  - o método público "tocar animação": void (String, boolean, boolean), declarado em classe do Pleasure Horizons;
 *  - o método público sem argumentos que devolve o enum de fase da cena (com constantes NONE e HAVING_SEX).
 *
 * Deve ser chamado SEMPRE na thread do servidor (dentro de server.execute ou de um comando).
 * Não usa tipos do Minecraft de propósito, para poder ser testado fora do jogo.
 */
public final class PleasureHorizonsBridge {

    public enum Result { OK, UNAVAILABLE, IN_SCENE, FAILED, SCENE_REQUESTED, NO_COUPLE_SCENE }

    private static final String PH_PACKAGE = "com.sandymandy.pleasurehorizons";
    private static final Logger SCENE_LOG = LoggerFactory.getLogger(PleasureHorizonsBridge.class);
    /** Evita repetir o mesmo aviso a cada consulta ao catálogo (o painel consulta várias vezes por abertura). */
    private static final java.util.Set<String> LOGGED_SCENE_ADDITIONS =
            java.util.concurrent.ConcurrentHashMap.newKeySet();

    private static final class Handles {
        Method play;
        Method phase;
        Method sceneList;
        Method startScene;
        Method setSitting;
        Method getSitting;
        Method setFollow;
        Method getFollow;
        boolean posesAvailable;
        boolean followStateAvailable;
        String problem; // null = tudo certo
        String sceneProblem;
    }

    private final Map<Class<?>, Handles> cache = new ConcurrentHashMap<>();
    private final SceneRotation sceneRotation = new SceneRotation();
    private final Logger log;

    public PleasureHorizonsBridge(Logger log) {
        this.log = log;
    }

    private Handles resolve(Class<?> cls) {
        return cache.computeIfAbsent(cls, this::discover);
    }

    /** Executa a descoberta antecipada para uma classe (smoke test), sem criar entidade. */
    public void probe(Class<?> entityClass) {
        if (entityClass != null) resolve(entityClass);
    }

    private Handles discover(Class<?> cls) {
        Handles h = new Handles();
        Map<String, Method> plays = new LinkedHashMap<>();
        Map<String, Method> phases = new LinkedHashMap<>();
        Map<String, Method> sceneLists = new LinkedHashMap<>();
        Map<String, Method> starters = new LinkedHashMap<>();
        for (Method m : cls.getMethods()) {
            if (Modifier.isStatic(m.getModifiers())) continue;
            if (!m.getDeclaringClass().getName().startsWith(PH_PACKAGE)) continue;
            Class<?>[] p = m.getParameterTypes();
            String id = m.getDeclaringClass().getSimpleName() + "." + m.getName();
            if (m.getReturnType() == void.class && p.length == 3
                    && p[0] == String.class && p[1] == boolean.class && p[2] == boolean.class) {
                plays.put(id, m);
            } else if (p.length == 0 && isScenePhase(m.getReturnType())) {
                phases.put(id, m);
            } else if (p.length == 0 && List.class.isAssignableFrom(m.getReturnType())) {
                sceneLists.put(id, m);
            } else if (m.getReturnType() == void.class && p.length == 2
                    && isPlayerType(p[0]) && isSceneType(p[1])) {
                starters.put(id, m);
            }
        }
        if (plays.size() != 1) {
            h.problem = "esperava 1 método de animação (String,boolean,boolean), achei " + plays.size()
                    + " " + plays.keySet();
        } else if (phases.size() != 1) {
            h.problem = "esperava 1 método de fase de cena, achei " + phases.size() + " " + phases.keySet();
        } else {
            h.play = plays.values().iterator().next();
            h.phase = phases.values().iterator().next();
            h.sceneList = sceneLists.values().stream().filter(this::looksLikeGirlSceneList).findFirst().orElse(null);
            h.startScene = starters.values().stream().findFirst().orElse(null);
            if (h.sceneList == null || h.startScene == null)
                h.sceneProblem = "API de cena de casal não encontrada";
            log.info("[jennyai] integração de cenas do Pleasure Horizons: {}",
                    h.sceneProblem == null ? "disponível" : "indisponível (" + h.sceneProblem + ")");
            log.info("[jennyai] adaptador do Pleasure Horizons OK: animação={}.{}  fase={}.{}",
                    h.play.getDeclaringClass().getSimpleName(), h.play.getName(),
                    h.phase.getDeclaringClass().getSimpleName(), h.phase.getName());
        }
        h.setSitting = findMethod(cls, "q", boolean.class);
        h.getSitting = findMethod(cls, "E");
        h.setFollow = findMethod(cls, "a", boolean.class);
        h.getFollow = findMethod(cls, "a");
        h.posesAvailable = h.setSitting != null && h.getSitting != null;
        h.followStateAvailable = h.setFollow != null && h.getFollow != null;

        boolean animationsOk = h.problem == null;
        boolean scenesOk = animationsOk && h.sceneProblem == null;
        log.info("[jennyai] smoke test do PH em {}: animações={}, cenas={}, sentar={}, seguirNativo={}",
                cls.getSimpleName(),
                animationsOk ? "ok" : "indisponível",
                scenesOk ? "ok" : "indisponível",
                h.posesAvailable ? "ok" : "indisponível",
                h.followStateAvailable ? "ok" : "indisponível");
        if (!h.posesAvailable) {
            log.warn("[jennyai] poses do PH indisponíveis: q(boolean)/E() não encontrados; "
                    + "Sentar/Levantar desativados, o restante da autonomia continua.");
        }
        if (!h.followStateAvailable) {
            log.info("[jennyai] estado nativo de seguir do PH indisponível: a(boolean)/a() não encontrados; "
                    + "seguindo apenas com navegação local.");
        }
        if (h.problem != null) {
            log.warn("[jennyai] adaptador do Pleasure Horizons INDISPONÍVEL: {}", h.problem);
        }
        return h;
    }

    private static boolean isPlayerType(Class<?> type) {
        String name = type.getName();
        return name.endsWith(".Player") || name.endsWith(".class_1657");
    }

    private static boolean isSceneType(Class<?> type) {
        return type.getName().equals(PH_PACKAGE + ".dP") || type.getSimpleName().equals("Scene");
    }

    private boolean looksLikeGirlSceneList(Method method) {
        try {
            // A assinatura genérica do JAR PH identifica a lista sem precisar de imports do mod.
            String generic = method.getGenericReturnType().getTypeName();
            return generic.contains(PH_PACKAGE + ".dP");
        } catch (Exception ignored) {
            return false;
        }
    }

    private static boolean isScenePhase(Class<?> t) {
        if (!t.isEnum()) return false;
        List<String> names = new ArrayList<>();
        for (Object c : t.getEnumConstants()) names.add(((Enum<?>) c).name());
        return names.contains("NONE") && names.contains("HAVING_SEX");
    }

    private static Method findMethod(Class<?> cls, String name, Class<?>... parameters) {
        try {
            return cls.getMethod(name, parameters);
        } catch (NoSuchMethodException | SecurityException e) {
            return null;
        }
    }

    public boolean isAvailable(Object entity) {
        return entity != null && resolve(entity.getClass()).problem == null;
    }

    /** true = a Jenny está numa cena/diálogo; false = livre; null = não foi possível saber. */
    public Boolean inScene(Object entity) {
        if (entity == null) return null;
        Handles h = resolve(entity.getClass());
        if (h.problem != null) return null;
        try {
            Object phase = h.phase.invoke(entity);
            return phase != null && !"NONE".equals(((Enum<?>) phase).name());
        } catch (Exception e) {
            log.warn("[jennyai] não consegui ler a fase da cena: {}", e.toString());
            return null;
        }
    }

    /** Toca a animação (uma vez; o próprio Pleasure Horizons limpa o override ao terminar). */
    public Result play(Object entity, String animation) {
        if (entity == null) return Result.FAILED;
        Handles h = resolve(entity.getClass());
        if (h.problem != null) return Result.UNAVAILABLE;
        Boolean scene = inScene(entity);
        if (scene == null) return Result.FAILED;   // sem saber se há cena, não arrisca
        if (scene) return Result.IN_SCENE;
        return invoke(h, entity, animation);
    }

    /** Limpa o override de animação (nome vazio). Também recusa durante cenas. */
    public Result stop(Object entity) {
        if (entity == null) return Result.FAILED;
        Handles h = resolve(entity.getClass());
        if (h.problem != null) return Result.UNAVAILABLE;
        Boolean scene = inScene(entity);
        if (scene == null) return Result.FAILED;
        if (scene) return Result.IN_SCENE;
        return invoke(h, entity, "");
    }

    /**
     * Liga/desliga a pose de sentada do PH 0.8.2. Os métodos q(boolean)/E() são os mesmos
     * usados pelo GirlSitGoal do próprio mod; se a versão mudar, as poses são desativadas
     * e o restante da autonomia continua.
     */
    public Result setSitting(Object entity, boolean sitting) {
        return invokePose(entity, true, sitting);
    }

    public Boolean isSitting(Object entity) {
        return readPose(entity, true);
    }

    /** Estado nativo de "seguir" do PH; usado apenas como fallback de compatibilidade. */
    public Result setFollowState(Object entity, boolean follow) {
        return invokePose(entity, false, follow);
    }

    public Boolean followState(Object entity) {
        return readPose(entity, false);
    }

    /** true quando q(boolean) e E() existem na classe; cacheado por classe. */
    public boolean posesAvailable(Object entity) {
        return entity != null && resolve(entity.getClass()).posesAvailable;
    }

    /** true quando a(boolean) e a() existem na classe; cacheado por classe. */
    public boolean followStateAvailable(Object entity) {
        return entity != null && resolve(entity.getClass()).followStateAvailable;
    }

    private Result invokePose(Object entity, boolean sitting, boolean value) {
        if (entity == null) return Result.FAILED;
        Handles h = resolve(entity.getClass());
        if (sitting ? !h.posesAvailable : !h.followStateAvailable) return Result.UNAVAILABLE;
        Method method = sitting ? h.setSitting : h.setFollow;
        if (method == null) return Result.UNAVAILABLE;
        try {
            method.invoke(entity, value);
            return Result.OK;
        } catch (Exception e) {
            log.warn("[jennyai] falha ao alterar {} do PH: {}",
                    sitting ? "pose de sentar" : "estado de seguir", e.toString());
            return Result.FAILED;
        }
    }

    private Boolean readPose(Object entity, boolean sitting) {
        if (entity == null) return null;
        Handles h = resolve(entity.getClass());
        if (sitting ? !h.posesAvailable : !h.followStateAvailable) return null;
        Method method = sitting ? h.getSitting : h.getFollow;
        if (method == null) return null;
        try {
            Object value = method.invoke(entity);
            return value instanceof Boolean b ? b : null;
        } catch (Exception e) {
            log.warn("[jennyai] falha ao ler {} do PH: {}",
                    sitting ? "pose de sentar" : "estado de seguir", e.toString());
            return null;
        }
    }

    /** Inicia uma cena conjunta do perfil da própria NPC, apenas após consentimento mútuo. */
    public Result startCoupleScene(Object entity, Object player, String characterId) {
        if (entity == null || player == null) return Result.FAILED;
        Handles h = resolve(entity.getClass());
        if (h.problem != null) return Result.UNAVAILABLE;
        Boolean scene = inScene(entity);
        if (scene == null) return Result.FAILED;
        if (scene) return Result.IN_SCENE;
        if (h.sceneProblem != null || h.sceneList == null || h.startScene == null) return Result.UNAVAILABLE;
        try {
            Object raw = h.sceneList.invoke(entity);
            if (!(raw instanceof List<?> scenes)) return Result.NO_COUPLE_SCENE;
            Map<String, Object> jointScenes = new LinkedHashMap<>();
            for (Object candidate : scenes) {
                if (candidate == null || !h.startScene.getParameterTypes()[1].isInstance(candidate)) continue;
                Method typeMethod = findSceneTypeMethod(candidate.getClass());
                if (typeMethod == null) continue;
                Object type = typeMethod.invoke(candidate);
                if (!(type instanceof Enum<?> sceneType)
                        || !("ON_PLAYER".equals(sceneType.name()) || "ON_BED".equals(sceneType.name())
                        || "STATIONARY_CONTACT".equals(sceneType.name()))) continue;
                jointScenes.putIfAbsent(sceneIdentifier(candidate), candidate);
            }
            addAdaptedJennyScenes(characterId, scenes, jointScenes);
            if (jointScenes.isEmpty()) return Result.NO_COUPLE_SCENE;

            UUID entityId = findUuid(entity.getClass(), entity);
            if (entityId == null) return Result.FAILED;
            String selectedId = sceneRotation.next(entityId, jointScenes.keySet().stream().toList());
            if (selectedId == null) return Result.NO_COUPLE_SCENE;
            h.startScene.invoke(entity, player, jointScenes.get(selectedId));
            return Result.SCENE_REQUESTED;
        } catch (Exception e) {
            log.warn("[jennyai] falha ao iniciar cena consensual do PH: {}", e.toString());
            return Result.FAILED;
        }
    }

    /**
     * Expõe as cenas adaptadas no catálogo nativo do PH. O retorno original é preservado
     * quando a entidade não é uma das três NPCs suportadas ou quando não há adições.
     */
    public static List<?> extendSceneCatalog(Object entity, List<?> existingScenes) {
        if (entity == null || existingScenes == null) return existingScenes;
        final String characterId;
        try {
            Method idMethod = entity.getClass().getMethod("I");
            Object value = idMethod.invoke(entity);
            if (!(value instanceof String id)) return existingScenes;
            characterId = id.toLowerCase(java.util.Locale.ROOT);
        } catch (Exception ignored) {
            return existingScenes;
        }
        if (!("mika".equals(characterId) || "lucy".equals(characterId) || "slime".equals(characterId)
                || "bia".equals(characterId) || "galath".equals(characterId)))
            return existingScenes;

        Map<String, Object> combined = new LinkedHashMap<>();
        for (Object scene : existingScenes) {
            if (scene != null) combined.putIfAbsent(sceneIdentifier(scene), scene);
        }
        addAdaptedJennyScenes(characterId, existingScenes, combined);
        if (combined.size() == existingScenes.size()) return existingScenes;
        return new ArrayList<>(combined.values());
    }
    private static Method findSceneTypeMethod(Class<?> cls) {
        for (Method m : cls.getMethods()) {
            if (m.getParameterCount() == 0 && m.getReturnType().isEnum()) return m;
        }
        return null;
    }

    private static UUID findUuid(Class<?> cls, Object entity) {
        for (Method m : cls.getMethods()) {
            if (m.getParameterCount() != 0 || m.getReturnType() != UUID.class) continue;
            try {
                Object value = m.invoke(entity);
                if (value instanceof UUID id) return id;
            } catch (Exception ignored) {
                // Tenta o próximo método sem argumentos que devolve UUID.
            }
        }
        return null;
    }

    private static String sceneIdentifier(Object scene) {
        for (Method m : scene.getClass().getMethods()) {
            if (m.getParameterCount() != 0 || m.getReturnType() != String.class) continue;
            try {
                Object value = m.invoke(scene);
                if (value instanceof String id && id.matches("[a-z0-9_:/.-]+")) return id;
            } catch (Exception ignored) {
                // Usa o identificador alternativo abaixo se a API mudou.
            }
        }
        return "scene-" + Integer.toHexString(System.identityHashCode(scene));
    }

    /**
     * Acrescenta equivalentes das cenas da Jenny usando IDs do rig nativo.
     * A mixin devolve uma cópia da lista do PH com essas cenas, sem mutar a lista original.
     */
    private static void addAdaptedJennyScenes(String characterId, List<?> existingScenes, Map<String, Object> jointScenes) {
        List<AdaptedScene> additions = new ArrayList<>(switch (characterId == null ? "" : characterId.toLowerCase(java.util.Locale.ROOT)) {
            case "mika" -> List.of(
                    new AdaptedScene("Missionary", true, List.of("missionary_intro"),
                            List.of("missionary_slow"), List.of("missionary_fast"), "missionary_cum",
                            "sitdown", "sitdownidle"),
                    new AdaptedScene("Cowgirl", true, List.of("cowgirl_intro"),
                            List.of("cowgirl_slow"), List.of("cowgirl_fast"), "cowgirl_cum",
                            "sitdown", "sitdownidle"),
                    new AdaptedScene("Doggy", true, List.of("doggy_start"),
                            List.of("doggy_slow"), List.of("doggy_fast"), "doggy_cum",
                            "sitdown", "sitdownidle", 1, true, false, true, false, 4.0f));
            case "bia" -> List.of(
                    new AdaptedScene("Hug", true, List.of("hug_start"),
                            List.of("hug_slow"), List.of("hug_fast"), "hug_cum",
                            "hug_prepare", "hug_wait", 1, true, false, true, false, 4.0f),
                    new AdaptedScene("Cowgirl", true, List.of("pw_cowgirlintro"),
                            List.of("pw_cowgirlsoft"), List.of("pw_cowgirlhard"), "pw_cowgirlcum",
                            "sitdown", "sitdownidle", 1, true, false, true, false, 3.0f),
                    new AdaptedScene("Missionary", true, List.of("pw_mstart"),
                            List.of("pw_mslow"), List.of("pw_mfast"), "pw_mcum",
                            "sitdown", "sitdownidle", 1, true, false, true, false, 3.0f),
                    new AdaptedScene("Blow Job", false, List.of("pw_blowjobintro2"),
                            List.of("pw_blowjobsuck"), List.of("pw_blowjobthrust"), "pw_blowjobcum",
                            null, null, 1, false, false, false, false, 4.0f));
            case "galath" -> List.of(
                    new AdaptedScene("Cunnilingus", true, List.of("cunnilingus_intro"),
                            List.of("cunnilingus_slow"), List.of("cunnilingus_fast"), "cunnilingus_cum",
                            "sitdowncunni", "sitdowncunni_idle", 1, true, false, false, false, 3.0f),
                    new AdaptedScene("Paizuri", true, List.of("paizuri_intro"),
                            List.of("paizuri_slow"), List.of("paizuri_fast"), "paizuri_cum",
                            "sitdown", "sitdownidle", 1, true, false, false, false, 2.5f, 0.25f),
                    new AdaptedScene("Thighjob", false, List.of("thighjob_intro"),
                            List.of("thighjob_slow"), List.of("thighjob_fast"), "thighjob_cum",
                            null, null, 1, false, false, false, false, 3.0f),
                    new AdaptedScene("Blow Job", false, List.of("mel_bj_start"),
                            List.of("mel_bj_slow"), List.of("mel_bj_fast"), "mel_bj_cum",
                            null, null, 1, false, false, false, false, 4.0f),
                    new AdaptedScene("Cowgirl 2", false, List.of("mel_cowgirl2_intro"),
                            List.of("mel_cowgirl2_insert"), List.of("mel_cowgirl2_fast"), "mel_cowgirl2_cum",
                            null, null, 1, true, false, true, false, 3.0f),
                    new AdaptedScene("Boobdrop", false, List.of("mel_boobdrop_intro"),
                            List.of("mel_boobdrop_slow"), List.of("mel_boobdrop_fast"), "mel_boobdrop_cum",
                            null, null, 1, true, false, false, false, 3.0f),
                    new AdaptedScene("Sagittarius", false, List.of("mel_sagittarius_start"),
                            List.of("mel_sagittarius_slow"), List.of("mel_sagittarius_fast"), "mel_sagittarius_cum",
                            null, null, 1, true, false, true, false, 3.0f),
                    new AdaptedScene("Amazon", false, List.of("tb_amazon_start"),
                            List.of("tb_amazon_slow"), List.of("tb_amazon_fast"), "tb_amazon_cum",
                            null, null, 1, true, false, true, false, 3.0f),
                    new AdaptedScene("Anal", true, List.of("mel_anal_start"),
                            List.of("mel_anal_slow"), List.of("mel_anal_fast"), "mel_anal_cum",
                            "mel_anal_prepare", "mel_anal_wait", 1, true, false, false, false, 3.0f));
            case "lucy" -> List.of(
                    new AdaptedScene("Blow Job", false, List.of("blowjob_intro"),
                            List.of("blowjob_slow"), List.of("blowjob_fast"), "blowjob_cum", null, null),
                    new AdaptedScene("Doggy", true, List.of("doggy_intro"),
                            List.of("doggy_slow"), List.of("doggy_fast1", "doggy_fast2"), "doggy_cum",
                            "doggy_lay_on_bed", "doggy_bed_idle"),
                    new AdaptedScene("Paizuri", false, List.of("paizuri_intro"),
                            List.of("paizuri_slow"), List.of("paizuri_fast"), "paizuri_cum", null, null),
                    new AdaptedScene("Thighjob 2 (Jenny)", false,
                            List.of("jenny_thigh_job_intro", "jenny_thigh_job_insert"),
                            List.of("jenny_thigh_job_soft"),
                            List.of("jenny_thigh_job_hard1", "jenny_thigh_job_hard2", "jenny_thigh_job_hard3"),
                            "jenny_thigh_job_cum", null, null, 1, true, false, false, false, 3.0f));
            case "slime" -> List.of(
                    new AdaptedScene("Doggy", true, List.of("doggy_intro"),
                            List.of("doggy_slow"), List.of("doggy_fast"), "doggy_cum",
                            "doggy_lay_on_bed", "doggy_bed_idle"));
            default -> List.of();
        });
        // Lucy e Slime Girl foram validadas em runtime com os blocos jenny_* e nao
        // apresentaram bugs visuais. Reativa-se o pacote da Jenny apenas para elas;
        // Mika, Bia e Galath continuam restritas aos assets nativos/validados.
        if ("lucy".equalsIgnoreCase(characterId) || "slime".equalsIgnoreCase(characterId)) {
            java.util.Set<String> seen = new java.util.HashSet<>();
            for (AdaptedScene spec : additions) {
                seen.add(spec.name().toLowerCase(java.util.Locale.ROOT));
            }
            for (AdaptedScene spec : jennySceneSpecs()) {
                if (seen.add(spec.name().toLowerCase(java.util.Locale.ROOT))) additions.add(spec);
            }
        }

        int added = 0;
        for (AdaptedScene spec : additions) {
            boolean alreadyPresent = existingScenes.stream().filter(java.util.Objects::nonNull)
                    .anyMatch(scene -> spec.name().equalsIgnoreCase(sceneName(scene))
                            || spec.name().equalsIgnoreCase(sceneIdentifier(scene)));
            if (alreadyPresent) continue;
            try {
                Object scene = buildAdaptedScene(spec);
                jointScenes.putIfAbsent(sceneIdentifier(scene), scene);
                added++;
            } catch (Exception e) {
                SCENE_LOG.warn("[jennyai] não consegui preparar a cena adaptada '{}' para {}: {}",
                        spec.name(), characterId, e.toString());
            }
        }
        if (added > 0 && LOGGED_SCENE_ADDITIONS.add(String.valueOf(characterId).toLowerCase(java.util.Locale.ROOT))) {
            SCENE_LOG.info("[jennyai] adicionadas {} cenas consensuais adaptadas para {} (sem alterar o perfil do PH)",
                    added, characterId);
        }
    }

    private static List<AdaptedScene> jennySceneSpecs() {
        return List.of(
                new AdaptedScene("Paizuri", false, List.of("jenny_paizuri_start"), List.of("jenny_paizuri_slow"), List.of("jenny_paizuri_fast"), "jenny_paizuri_cum", null, null, 1, false, false, false, false, 2f),
                new AdaptedScene("Blow Job", false, List.of("jenny_blowjobintro"), List.of("jenny_blowjobsuck"), List.of("jenny_blowjobthrust"), "jenny_blowjobcum", null, null, 1, false, false, false, false, 4f),
                new AdaptedScene("Missionary", true, List.of("jenny_doggystart"), List.of("jenny_doggyslow"), List.of("jenny_doggyfast_hard"), "jenny_doggycum", "jenny_doggygoonbed", "jenny_doggywait", 1, true, false, false, false, 4f),
                new AdaptedScene("Cunnilingus", true, List.of("jenny_cunnilingus_intro"), List.of("jenny_cunnilingus_slow"), List.of("jenny_cunnilingus_fast"), "jenny_cunnilingus_cum", "jenny_sitdowncunni", "jenny_sitdowncunni_idle", 1, true, false, false, false, 3f),
                new AdaptedScene("Assjob", true, List.of("jenny_assjob_start"), List.of("jenny_assjob_slow"), List.of("jenny_assjob_fast"), "jenny_assjob_cum", "jenny_assjob_goon_bed", "jenny_assjob_wait", 1, true, false, false, false, 3f),
                new AdaptedScene("Thighjob", false, List.of("jenny_thighjob_intro"), List.of("jenny_thighjob_slow"), List.of("jenny_thighjob_fast"), "jenny_thighjob_cum", null, null, 1, true, false, false, false, 3f),
                new AdaptedScene("Thighjob 2 (Jenny)", false, List.of("jenny_thigh_job_intro", "jenny_thigh_job_insert"), List.of("jenny_thigh_job_soft"), List.of("jenny_thigh_job_hard1", "jenny_thigh_job_hard2", "jenny_thigh_job_hard3"), "jenny_thigh_job_cum", null, null, 1, true, false, false, false, 3f),
                new AdaptedScene("69", false, List.of("jenny_sn_intro"), List.of("jenny_sn_slow"), List.of("jenny_sn_fast"), "jenny_sn_cum", null, null, 1, true, false, false, false, 3f),
                new AdaptedScene("Handjob", false, List.of("jenny_handjobstart"), List.of("jenny_handjobslow"), List.of("jenny_handjobfast"), "jenny_handjobcum", null, null, 1, true, false, false, false, 3f),
                new AdaptedScene("Face Sitting", true, List.of("jenny_sit_intro"), List.of("jenny_sit_slow"), List.of("jenny_sit_fast"), "jenny_sit_cum", "jenny_sitdown1", "jenny_sitdownidle1", 1, true, false, false, false, 3f),
                new AdaptedScene("Doggy", true, List.of("jenny_doggystart"), List.of("jenny_doggyslow"), List.of("jenny_doggyfast_soft"), "jenny_doggycum", "jenny_doggygoonbed", "jenny_doggywait", 1, true, false, true, false, 3f),
                new AdaptedScene("Sitting", true, List.of("jenny_sitting_starting"), List.of("jenny_sitting_slow"), List.of("jenny_sitting_fast"), "jenny_sitting_cum", "jenny_sitdown", "jenny_sitdownidle", 1, true, false, true, false, 3f),
                new AdaptedScene("Sagittarius", false, List.of("jenny_sagittarius_start"), List.of("jenny_sagittarius_slow"), List.of("jenny_sagittarius_fast"), "jenny_sagittarius_cum", null, null, 1, true, false, true, false, 3f),
                new AdaptedScene("Reverse Cowgirl", true, List.of("jenny_reverse_cowgirl_intro"), List.of("jenny_reverse_cowgirl_slow"), List.of("jenny_reverse_cowgirl_fast"), "jenny_reverse_cowgirl_cum", "jenny_sitdown1", "jenny_sitdownidle1", 1, true, false, true, false, 3f),
                new AdaptedScene("Reverse Cowgirl 2", false, List.of("jenny_reverse_cowgirl_2_intro"), List.of("jenny_reverse_cowgirl_2_slow"), List.of("jenny_reverse_cowgirl_2_fast"), "jenny_reverse_cowgirl_2_cum", null, null, 1, true, true, false, false, 3f),
                new AdaptedScene("Cowgirl", true, List.of("jenny_cowgirlintro"), List.of("jenny_cowgirlsoft"), List.of("jenny_cowgirlhard"), "jenny_cowgirlcum", "jenny_sitdown1", "jenny_sitdownidle1", 1, true, false, true, false, 3f),
                new AdaptedScene("Anal", true, List.of("jenny_anal_start"), List.of("jenny_anal_slow"), List.of("jenny_anal_fast"), "jenny_anal_cum", "jenny_anal_prepare", "jenny_anal_wait", 1, true, false, false, false, 3f),
                new AdaptedScene("Missionary 2", true, List.of("jenny_missionary_2_intro", "jenny_missionary_2_insert"), List.of("jenny_missionary_2_soft"), List.of("jenny_missionary_2_hard"), "jenny_missionary_2_cum", "jenny_sitdown", "jenny_sitdownidle", 1, true, false, false, false, 3f),
                new AdaptedScene("Missionary 3", true, List.of("jenny_prone_doggy_intro_start"), List.of("jenny_prone_doggy_soft"), List.of("jenny_prone_doggy_hard1", "jenny_prone_doggy_hard2", "jenny_prone_doggy_hard3"), "jenny_prone_doggy_cum", "jenny_sitdown1", "jenny_sitdownidle1", 1, true, false, false, false, 3f),
                new AdaptedScene("Missionary 4", true, List.of("jenny_missionary_3_intro"), List.of("jenny_missionary_3_slow"), List.of("jenny_missionary_3_fast"), "jenny_missionary_3_cum", "jenny_sitdown1", "jenny_sitdownidle1", 1, true, false, false, false, 3f),
                new AdaptedScene("Blowjob on Bed", true, List.of("jenny_blowjob_bed_intro"), List.of("jenny_blowjob_bed_slow"), List.of("jenny_blowjob_bed_fast"), "jenny_blowjob_bed_cum", "jenny_sitdown1", "jenny_sitdownidle1", 1, true, false, false, false, 3f),
                new AdaptedScene("Paizuri on Bed", true, List.of("jenny_paizuri_on_bed_intro"), List.of("jenny_paizuri_on_bed_slow"), List.of("jenny_paizuri_on_bed_fast"), "jenny_paizuri_on_bed_cum", "jenny_sitdown1", "jenny_sitdownidle1", 1, true, false, false, false, 3f),
                new AdaptedScene("Full Nelson", false, List.of("jenny_carry_intro"), List.of("jenny_carry_slow"), List.of("jenny_carry_fast"), "jenny_carry_cum", null, null, 1, true, false, true, false, 3f),
                new AdaptedScene("Prone Doggy", false, List.of("jenny_doggy_2_intro"), List.of("jenny_doggy_2_slow"), List.of("jenny_doggy_2_fast"), "jenny_doggy_2_cum", null, null, 1, true, false, true, false, 3f),
                new AdaptedScene("Lifted Anal", false, List.of("jenny_lifed_anal_start"), List.of("jenny_lifed_anal_slow"), List.of("jenny_lifed_anal_fast"), "jenny_lifed_anal_cum", null, null, 1, true, false, false, false, 3f)
        );
    }

    private static Object buildAdaptedScene(AdaptedScene spec) throws Exception {
        Class<?> sceneClass = Class.forName(PH_PACKAGE + ".dP");
        Method factory = sceneClass.getMethod(spec.onBed() ? "a" : "b", String.class);
        Object builder = factory.invoke(null, spec.name());
        Class<?> builderClass = builder.getClass();

        builderClass.getMethod("a", String[].class)
                .invoke(builder, (Object) spec.intro().toArray(String[]::new));
        builderClass.getMethod("b", String[].class)
                .invoke(builder, (Object) spec.slow().toArray(String[]::new));
        builderClass.getMethod("c", String[].class)
                .invoke(builder, (Object) spec.fast().toArray(String[]::new));
        builderClass.getMethod("a", String.class, float.class)
                .invoke(builder, spec.cum(), spec.cumThreshold());

        // O nível 1 mantém as cenas acessíveis; o consentimento e o namoro já são validados pelo JennyAI.
        Field requiredLevel = builderClass.getField("a");
        requiredLevel.setInt(builder, spec.requiredLevel());
        builderClass.getField("c").setBoolean(builder, spec.needsToStrip());
        builderClass.getField("d").setBoolean(builder, spec.useKeyframe());
        builderClass.getField("e").setBoolean(builder, spec.countsTowardsImpregnation());
        builderClass.getField("f").setBoolean(builder, spec.hidePlayer());

        if (spec.onBed()) {
            builderClass.getMethod("a", String.class, String.class)
                    .invoke(builder, spec.layOnBed(), spec.bedIdle());
            Field bedOffset = builderClass.getField("g");
            bedOffset.setFloat(builder, spec.bedOffset());
        }
        return builderClass.getMethod("a").invoke(builder);
    }

    private static String sceneName(Object scene) {
        try {
            Object value = scene.getClass().getMethod("b").invoke(scene);
            return value instanceof String name ? name : "";
        } catch (Exception ignored) {
            return "";
        }
    }

    private record AdaptedScene(String name, boolean onBed, List<String> intro, List<String> slow,
                                List<String> fast, String cum, String layOnBed, String bedIdle,
                                int requiredLevel, boolean needsToStrip, boolean useKeyframe,
                                boolean countsTowardsImpregnation, boolean hidePlayer, float cumThreshold,
                                float bedOffset) {
        private AdaptedScene(String name, boolean onBed, List<String> intro, List<String> slow,
                             List<String> fast, String cum, String layOnBed, String bedIdle) {
            this(name, onBed, intro, slow, fast, cum, layOnBed, bedIdle,
                    1, false, false, false, false, 3.0f, 0.0f);
        }

        private AdaptedScene(String name, boolean onBed, List<String> intro, List<String> slow,
                             List<String> fast, String cum, String layOnBed, String bedIdle,
                             int requiredLevel, boolean needsToStrip, boolean useKeyframe,
                             boolean countsTowardsImpregnation, boolean hidePlayer, float cumThreshold) {
            this(name, onBed, intro, slow, fast, cum, layOnBed, bedIdle, requiredLevel, needsToStrip,
                    useKeyframe, countsTowardsImpregnation, hidePlayer, cumThreshold, 0.0f);
        }
    }
    private Result invoke(Handles h, Object entity, String animation) {
        try {
            h.play.invoke(entity, animation, false, false);
            return Result.OK;
        } catch (Exception e) {
            log.warn("[jennyai] falha ao tocar animação '{}': {}", animation, e.toString());
            return Result.FAILED;
        }
    }

    /** Texto de diagnóstico para o comando /jennyai status. */
    public String describe(Object entity) {
        return describe(entity, JennyLang.EN_US);
    }

    public String describe(Object entity, JennyLang lang) {
        if (entity == null) return JennyTranslations.tr(lang, "jennyai.bridge.no_entity");
        Handles h = resolve(entity.getClass());
        String poses = JennyTranslations.tr(lang,
                h.posesAvailable ? "jennyai.bridge.poses.ok" : "jennyai.bridge.poses.unavailable");
        String follow = JennyTranslations.tr(lang,
                h.followStateAvailable ? "jennyai.bridge.follow.ok" : "jennyai.bridge.follow.unavailable");
        String scenes = h.sceneProblem == null
                ? JennyTranslations.tr(lang, "jennyai.bridge.scenes.ok")
                : JennyTranslations.tr(lang, "jennyai.bridge.scenes.unavailable", h.sceneProblem);
        if (h.problem != null) {
            return JennyTranslations.tr(lang, "jennyai.bridge.unavailable", h.problem, scenes, poses, follow);
        }
        Boolean scene = inScene(entity);
        String inScene = scene == null ? "?"
                : JennyTranslations.tr(lang, scene ? "jennyai.bridge.in_scene.yes" : "jennyai.bridge.in_scene.no");
        return JennyTranslations.tr(lang, "jennyai.bridge.available",
                h.play.getName(), h.phase.getName(), inScene, scenes, poses, follow);
    }
}

