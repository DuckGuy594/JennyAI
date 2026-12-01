package dev.jennyai;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import org.slf4j.Logger;

import java.io.Reader;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Persistência dos medidores e do modo de autonomia, por jogador e personagem. */
public final class NpcStateManager {
    public static final int SCHEMA_VERSION = 2;
    /** Entradas sem atividade por mais de 30 dias são removidas. */
    static final long MAX_AGE_MS = 30L * 24L * 60L * 60L * 1000L;
    /** Limite duro para muitos jogadores/personagens; remove as entradas mais antigas. */
    static final int MAX_ENTRIES = 4096;

    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();

    private static final class SavedData {
        Integer schemaVersion;
        Map<String, Map<String, NpcNeeds>> players = new HashMap<>();
    }

    private final Logger log;
    private final Path file;
    private final Map<UUID, Map<String, NpcNeeds>> players = new HashMap<>();

    private NpcStateManager(Logger log, Path worldRoot) {
        this.log = log;
        this.file = worldRoot.resolve("data").resolve("jennyai-npc-state.json");
    }

    public static NpcStateManager load(Logger log, Path worldRoot) {
        return load(log, worldRoot, System.currentTimeMillis());
    }

    static NpcStateManager load(Logger log, Path worldRoot, long now) {
        NpcStateManager manager = new NpcStateManager(log, worldRoot);
        if (!Files.exists(manager.file)) return manager;
        try (Reader reader = Files.newBufferedReader(manager.file)) {
            SavedData saved = GSON.fromJson(reader, SavedData.class);
            if (saved == null || saved.players == null) return manager;
            int version = saved.schemaVersion == null ? 1 : saved.schemaVersion;
            if (version > SCHEMA_VERSION) {
                manager.log.warn("[jennyai] estado de autonomia em schema v{} (mais novo que v{}); "
                        + "carregando apenas os campos conhecidos.", version, SCHEMA_VERSION);
            }
            saved.players.forEach((playerId, characters) -> {
                try {
                    UUID uuid = UUID.fromString(playerId);
                    if (characters == null) return;
                    Map<String, NpcNeeds> normalized = manager.players.computeIfAbsent(uuid, ignored -> new HashMap<>());
                    characters.forEach((characterId, needs) -> {
                        if (needs == null || characterId == null || characterId.isBlank()) return;
                        needs.normalize();
                        normalized.put(characterId, needs);
                    });
                } catch (IllegalArgumentException ignored) {
                    manager.log.warn("[jennyai] UUID inválido no arquivo de autonomia: {}", playerId);
                }
            });
            int removed = manager.prune(now);
            if (version < SCHEMA_VERSION || removed > 0) {
                manager.log.info("[jennyai] estado de autonomia: schema v{} -> v{}, {} entradas antigas removidas, {} restantes.",
                        version, SCHEMA_VERSION, removed, manager.count());
            }
        } catch (Exception e) {
            manager.log.warn("[jennyai] não consegui carregar o estado de autonomia: {}", e.toString());
        }
        return manager;
    }

    public synchronized NpcNeeds get(UUID player, String characterId) {
        NpcNeeds needs = players.computeIfAbsent(player, ignored -> new HashMap<>())
                .computeIfAbsent(characterId, ignored -> new NpcNeeds());
        needs.lastSeenAt = System.currentTimeMillis();
        return needs;
    }

    /** Marca todas as NPCs de um jogador como vistas; chamado no login. */
    public synchronized void touchPlayer(UUID player) {
        Map<String, NpcNeeds> characters = players.get(player);
        if (characters == null) return;
        long now = System.currentTimeMillis();
        for (NpcNeeds needs : characters.values()) needs.lastSeenAt = now;
    }

    public synchronized void save() {
        try {
            Files.createDirectories(file.getParent());
            long now = System.currentTimeMillis();
            int removed = prune(now);
            SavedData saved = new SavedData();
            saved.schemaVersion = SCHEMA_VERSION;
            players.forEach((playerId, characters) -> {
                Map<String, NpcNeeds> copy = new HashMap<>();
                characters.forEach((characterId, needs) -> {
                    needs.normalize();
                    copy.put(characterId, needs);
                });
                saved.players.put(playerId.toString(), copy);
            });
            String json = GSON.toJson(saved);
            Path tmp = file.resolveSibling(file.getFileName() + ".tmp");
            Files.writeString(tmp, json);
            try {
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException e) {
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
            }
            if (removed > 0) {
                log.info("[jennyai] estado de autonomia: {} entradas antigas removidas no save; {} restantes.",
                        removed, count());
            }
        } catch (Exception e) {
            log.warn("[jennyai] não consegui salvar o estado de autonomia: {}", e.toString());
        }
    }

    private int prune(long now) {
        int before = count();
        players.values().forEach(characters -> characters.entrySet().removeIf(entry -> {
            NpcNeeds needs = entry.getValue();
            long seen = needs.lastSeenAt > 0L ? needs.lastSeenAt : needs.updatedAt;
            return seen <= 0L || now - seen > MAX_AGE_MS;
        }));
        players.entrySet().removeIf(entry -> entry.getValue().isEmpty());

        int over = count() - MAX_ENTRIES;
        if (over > 0) {
            List<Map.Entry<UUID, String>> oldest = new ArrayList<>();
            players.forEach((player, characters) ->
                    characters.keySet().forEach(character -> oldest.add(Map.entry(player, character))));
            oldest.sort(Comparator.comparingLong(entry -> {
                NpcNeeds needs = players.get(entry.getKey()).get(entry.getValue());
                return needs.lastSeenAt > 0L ? needs.lastSeenAt : needs.updatedAt;
            }));
            for (int i = 0; i < over && i < oldest.size(); i++) {
                Map.Entry<UUID, String> entry = oldest.get(i);
                Map<String, NpcNeeds> characters = players.get(entry.getKey());
                if (characters != null) {
                    characters.remove(entry.getValue());
                    if (characters.isEmpty()) players.remove(entry.getKey());
                }
            }
        }
        return before - count();
    }

    private int count() {
        int total = 0;
        for (Map<String, NpcNeeds> characters : players.values()) total += characters.size();
        return total;
    }
}
