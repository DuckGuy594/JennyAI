package dev.jennyai;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import net.fabricmc.loader.api.FabricLoader;
import org.slf4j.Logger;

import java.io.Reader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/** Progresso de relacionamento local, por jogador e personagem, separado dos dados do Pleasure Horizons. */
public final class RelationshipManager {
    public static final String DEFAULT_CHARACTER_ID = "jenny";
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static final Path LEGACY_FILE = FabricLoader.getInstance().getConfigDir().resolve("jennyai-relationships.json");
    private static final DateTimeFormatter HISTORY_TIME = DateTimeFormatter.ofPattern("dd/MM HH:mm");

    public enum Level { UNKNOWN, FRIEND, GIRLFRIEND, WIFE }
    public enum ImportResult { IMPORTED, NOT_FOUND, ALREADY_HAS_DATA }
    public record Snapshot(int level, int progress, boolean proposalPending, boolean canPropose, String history) {}
    public record Change(int points, boolean proposalCreated, String event) {}
    public record Decision(boolean applied, int level, String message) {}

    private static final class Profile {
        int level;
        int progress;
        boolean proposalPending;
        long lastGiftAt;
        Deque<String> history = new ArrayDeque<>();
    }

    private static final class SavedData {
        Map<String, Map<String, Profile>> characters = new HashMap<>();
        // Campo do formato antigo. Ainda é lido para migrar os mundos existentes para Jenny.
        Map<String, Profile> players;
    }

    private final Logger log;
    private final Path file;
    private final Map<UUID, Map<String, Profile>> profiles = new HashMap<>();

    private RelationshipManager(Logger log, Path worldRoot) {
        this.log = log;
        this.file = worldRoot.resolve("data").resolve("jennyai-relationships.json");
    }

    public static RelationshipManager load(Logger log, Path worldRoot) {
        RelationshipManager manager = new RelationshipManager(log, worldRoot);
        if (!Files.exists(manager.file)) return manager;
        try (Reader reader = Files.newBufferedReader(manager.file)) {
            SavedData saved = GSON.fromJson(reader, SavedData.class);
            if (saved != null) {
                if (saved.characters != null) saved.characters.forEach((playerId, characterProfiles) -> {
                    try {
                        UUID uuid = UUID.fromString(playerId);
                        if (characterProfiles == null) return;
                        Map<String, Profile> normalized = manager.profiles.computeIfAbsent(uuid,
                                ignored -> new HashMap<>());
                        characterProfiles.forEach((characterId, profile) -> {
                            if (profile != null) {
                                normalize(profile);
                                normalized.put(normalizeCharacterId(characterId), profile);
                            }
                        });
                    } catch (IllegalArgumentException ignored) {
                        log.warn("[jennyai] UUID inválido no arquivo de relacionamento: {}", playerId);
                    }
                });
                // Arquivos 1.5–1.7 tinham um único relacionamento por jogador: esse perfil sempre era o da Jenny.
                if (saved.players != null) saved.players.forEach((playerId, profile) -> {
                    try {
                        UUID uuid = UUID.fromString(playerId);
                        if (profile != null) {
                            normalize(profile);
                            manager.profiles.computeIfAbsent(uuid, ignored -> new HashMap<>())
                                    .putIfAbsent(DEFAULT_CHARACTER_ID, profile);
                        }
                    } catch (IllegalArgumentException ignored) {
                        log.warn("[jennyai] UUID inválido no arquivo de relacionamento legado: {}", playerId);
                    }
                });
            }
        } catch (Exception e) {
            log.warn("[jennyai] não consegui carregar os relacionamentos: {}", e.toString());
        }
        return manager;
    }

    /** Importa apenas o perfil deste jogador do formato antigo, compartilhado entre mundos. */
    public synchronized ImportResult importLegacyProfile(UUID player) {
        Profile current = profileOrNull(player, DEFAULT_CHARACTER_ID);
        if (hasData(current)) return ImportResult.ALREADY_HAS_DATA;
        if (!Files.exists(LEGACY_FILE)) return ImportResult.NOT_FOUND;
        try (Reader reader = Files.newBufferedReader(LEGACY_FILE)) {
            SavedData saved = GSON.fromJson(reader, SavedData.class);
            Profile legacy = saved == null || saved.players == null ? null : saved.players.get(player.toString());
            if (!hasData(legacy)) return ImportResult.NOT_FOUND;
            legacy.level = clamp(legacy.level, 0, 3);
            legacy.progress = clamp(legacy.progress, 0, 100);
            if (legacy.history == null) legacy.history = new ArrayDeque<>();
            profiles.computeIfAbsent(player, ignored -> new HashMap<>()).put(DEFAULT_CHARACTER_ID, legacy);
            save();
            return ImportResult.IMPORTED;
        } catch (Exception e) {
            log.warn("[jennyai] não consegui importar o relacionamento antigo: {}", e.toString());
            return ImportResult.NOT_FOUND;
        }
    }

    public synchronized void save() {
        try {
            Files.createDirectories(file.getParent());
            SavedData saved = new SavedData();
            profiles.forEach((playerId, characterProfiles) -> {
                Map<String, Profile> copy = new HashMap<>();
                characterProfiles.forEach((characterId, profile) ->
                        copy.put(normalizeCharacterId(characterId), profile));
                saved.characters.put(playerId.toString(), copy);
            });
            Files.writeString(file, GSON.toJson(saved));
        } catch (Exception e) {
            log.warn("[jennyai] não consegui salvar os relacionamentos do mundo: {}", e.toString());
        }
    }

    public synchronized Change recordInteraction(UUID player, String text) {
        return recordInteraction(player, DEFAULT_CHARACTER_ID, text, JennyLang.PT_BR);
    }

    public synchronized Change recordInteraction(UUID player, String characterId, String text) {
        return recordInteraction(player, characterId, text, JennyLang.PT_BR);
    }

    public synchronized Change recordInteraction(UUID player, String characterId, String text, JennyLang lang) {
        Profile profile = profile(player, characterId);
        String normalized = text == null ? "" : text.toLowerCase(java.util.Locale.ROOT);
        int points;
        String description;
        if (containsAny(normalized, "odeio", "idiota", "burra", "cala a boca", "detesto", "inútil")) {
            points = -5;
            description = JennyTranslations.tr(lang, "jennyai.rel.history.negative");
        } else if (containsAny(normalized, "obrigad", "amo você", "gosto de você", "você é legal", "adorei")) {
            points = 3;
            description = JennyTranslations.tr(lang, "jennyai.rel.history.kind");
        } else {
            points = 1;
            description = JennyTranslations.tr(lang, "jennyai.rel.history.neutral");
        }
        profile.progress = clamp(profile.progress + points, 0, 100);
        addHistory(profile, description);
        boolean proposal = prepareProposal(profile, characterId, lang);
        save();
        return new Change(points, proposal, description);
    }

    public synchronized Change recordGift(UUID player, String itemName, int points) {
        return recordGift(player, DEFAULT_CHARACTER_ID, itemName, points, JennyLang.PT_BR);
    }

    public synchronized Change recordGift(UUID player, String characterId, String itemName, int points) {
        return recordGift(player, characterId, itemName, points, JennyLang.PT_BR);
    }

    public synchronized Change recordGift(UUID player, String characterId, String itemName, int points, JennyLang lang) {
        Profile profile = profile(player, characterId);
        long now = System.currentTimeMillis();
        if (now - profile.lastGiftAt < 5_000L)
            return new Change(0, false, JennyTranslations.tr(lang, "jennyai.rel.gift.cooldown"));
        profile.lastGiftAt = now;
        int awarded = Math.max(1, points);
        profile.progress = clamp(profile.progress + awarded, 0, 100);
        String description = JennyTranslations.tr(lang, "jennyai.rel.history.gift", itemName, awarded);
        addHistory(profile, description);
        boolean proposal = prepareProposal(profile, characterId, lang);
        save();
        return new Change(awarded, proposal, description);
    }

    public synchronized Snapshot snapshot(UUID player) {
        return snapshot(player, DEFAULT_CHARACTER_ID);
    }

    public synchronized Snapshot snapshot(UUID player, String characterId) {
        Profile profile = profile(player, characterId);
        return new Snapshot(profile.level, profile.progress, profile.proposalPending,
                profile.progress >= 60 && profile.level < 3,
                String.join("\n", profile.history));
    }

    public synchronized String levelName(UUID player) {
        return levelName(player, DEFAULT_CHARACTER_ID);
    }

    public synchronized String levelName(UUID player, String characterId) {
        return levelName(profile(player, characterId).level);
    }

    public synchronized Decision accept(UUID player) {
        return accept(player, DEFAULT_CHARACTER_ID, JennyLang.PT_BR);
    }

    public synchronized Decision accept(UUID player, String characterId) {
        return accept(player, characterId, JennyLang.PT_BR);
    }

    public synchronized Decision accept(UUID player, String characterId, JennyLang lang) {
        Profile profile = profile(player, characterId);
        if (!profile.proposalPending)
            return new Decision(false, profile.level, JennyTranslations.tr(lang, "jennyai.rel.accept.no_pending"));
        profile.level = Math.min(3, profile.level + 1);
        profile.progress = 0;
        profile.proposalPending = false;
        addHistory(profile, JennyTranslations.tr(lang, "jennyai.rel.history.accepted", levelName(profile.level, lang)));
        save();
        return new Decision(true, profile.level,
                JennyTranslations.tr(lang, "jennyai.rel.accept.success", levelName(profile.level, lang)));
    }

    public synchronized Decision decline(UUID player) {
        return decline(player, DEFAULT_CHARACTER_ID, JennyLang.PT_BR);
    }

    public synchronized Decision decline(UUID player, String characterId) {
        return decline(player, characterId, JennyLang.PT_BR);
    }

    public synchronized Decision decline(UUID player, String characterId, JennyLang lang) {
        Profile profile = profile(player, characterId);
        if (!profile.proposalPending)
            return new Decision(false, profile.level, JennyTranslations.tr(lang, "jennyai.rel.decline.no_pending"));
        profile.proposalPending = false;
        profile.progress = Math.min(profile.progress, 50);
        addHistory(profile, JennyTranslations.tr(lang, "jennyai.rel.history.declined"));
        save();
        return new Decision(true, profile.level, JennyTranslations.tr(lang, "jennyai.rel.decline.success"));
    }

    /** Jenny aceita a iniciativa do jogador quando já existe afinidade suficiente (60/100). */
    public synchronized Decision propose(UUID player) {
        return propose(player, DEFAULT_CHARACTER_ID, JennyLang.PT_BR);
    }

    public synchronized Decision propose(UUID player, String characterId) {
        return propose(player, characterId, JennyLang.PT_BR);
    }

    public synchronized Decision propose(UUID player, String characterId, JennyLang lang) {
        Profile profile = profile(player, characterId);
        String characterName = characterName(characterId);
        if (profile.proposalPending)
            return new Decision(false, profile.level,
                    JennyTranslations.tr(lang, "jennyai.rel.propose.pending", characterName));
        if (profile.level >= 3)
            return new Decision(false, profile.level, JennyTranslations.tr(lang, "jennyai.rel.propose.max"));
        if (profile.progress < 60) {
            profile.progress = Math.max(0, profile.progress - 5);
            addHistory(profile, JennyTranslations.tr(lang, "jennyai.rel.history.early", characterName));
            save();
            return new Decision(true, profile.level, JennyTranslations.tr(lang, "jennyai.rel.propose.early"));
        }
        profile.level++;
        profile.progress = 0;
        addHistory(profile, JennyTranslations.tr(lang, "jennyai.rel.history.player_accepted",
                characterName, levelName(profile.level, lang)));
        save();
        return new Decision(true, profile.level,
                JennyTranslations.tr(lang, "jennyai.rel.propose.success", levelName(profile.level, lang)));
    }

    public synchronized Decision answerProposal(UUID player, String text) {
        return answerProposal(player, DEFAULT_CHARACTER_ID, text, JennyLang.PT_BR);
    }

    public synchronized Decision answerProposal(UUID player, String characterId, String text) {
        return answerProposal(player, characterId, text, JennyLang.PT_BR);
    }

    public synchronized Decision answerProposal(UUID player, String characterId, String text, JennyLang lang) {
        Profile profile = profile(player, characterId);
        if (!profile.proposalPending) return new Decision(false, profile.level, "");
        String answer = text == null ? "" : text.toLowerCase(java.util.Locale.ROOT)
                .replaceAll("[^\\p{L}\\p{N} ]", " ").trim().replaceAll("\\s+", " ");
        if (java.util.Set.of("sim", "aceito", "claro", "quero", "eu aceito", "sim aceito",
                "yes", "yeah", "yep", "sure", "i accept", "i do",
                "sí", "si", "acepto", "yo acepto",
                "да", "конечно", "согласен", "согласна", "принимаю").contains(answer))
            return accept(player, characterId, lang);
        if (java.util.Set.of("não", "nao", "recuso", "agora não", "agora nao", "não aceito", "nao aceito",
                "no", "nope", "not now", "i decline", "i refuse",
                "ahora no", "no acepto", "rechazo",
                "нет", "не сейчас", "не согласен", "не согласна", "отказываюсь").contains(answer))
            return decline(player, characterId, lang);
        return new Decision(false, profile.level, "");
    }

    public static String levelName(int level) {
        return levelName(level, JennyLang.PT_BR);
    }

    public static String levelName(int level, JennyLang lang) {
        return JennyTranslations.tr(lang, "jennyai.level." + clamp(level, 0, 3));
    }

    private Profile profile(UUID player, String characterId) {
        String key = normalizeCharacterId(characterId);
        return profiles.computeIfAbsent(player, ignored -> new HashMap<>())
                .computeIfAbsent(key, ignored -> new Profile());
    }

    private Profile profileOrNull(UUID player, String characterId) {
        Map<String, Profile> byCharacter = profiles.get(player);
        return byCharacter == null ? null : byCharacter.get(normalizeCharacterId(characterId));
    }

    private boolean prepareProposal(Profile profile, String characterId, JennyLang lang) {
        if (profile.level < 3 && profile.progress >= 100 && !profile.proposalPending) {
            profile.proposalPending = true;
            addHistory(profile, JennyTranslations.tr(lang, "jennyai.rel.history.proposed",
                    characterName(characterId), levelName(profile.level + 1, lang)));
            return true;
        }
        return false;
    }

    private static String normalizeCharacterId(String characterId) {
        if (characterId == null || characterId.isBlank()) return DEFAULT_CHARACTER_ID;
        return characterId.trim().toLowerCase(java.util.Locale.ROOT);
    }

    private static String characterName(String characterId) {
        return switch (normalizeCharacterId(characterId)) {
            case "jenny" -> "Jenny";
            case "mika" -> "Mika";
            case "lucy" -> "Lucy";
            case "bia" -> "Bia";
            case "slime", "slime_girl" -> "Slime Girl";
            case "galath" -> "Galath";
            default -> normalizeCharacterId(characterId);
        };
    }

    private static void normalize(Profile profile) {
        profile.level = clamp(profile.level, 0, 3);
        profile.progress = clamp(profile.progress, 0, 100);
        if (profile.history == null) profile.history = new ArrayDeque<>();
    }

    private void addHistory(Profile profile, String entry) {
        if (entry.length() > 120) entry = entry.substring(0, 120);
        profile.history.addFirst("[" + LocalDateTime.now().format(HISTORY_TIME) + "] " + entry);
        while (profile.history.size() > 8) profile.history.removeLast();
    }

    private static boolean hasData(Profile profile) {
        return profile != null && (profile.level > 0 || profile.progress > 0 || profile.proposalPending
                || profile.history != null && !profile.history.isEmpty());
    }

    private static boolean containsAny(String text, String... parts) {
        for (String part : parts) if (text.equals(part) || text.contains(part)) return true;
        return false;
    }

    private static int clamp(int value, int min, int max) {
        return Math.max(min, Math.min(max, value));
    }
}
