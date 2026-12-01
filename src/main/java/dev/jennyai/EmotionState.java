package dev.jennyai;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import net.fabricmc.loader.api.FabricLoader;
import org.slf4j.Logger;

import java.io.Reader;
import java.nio.file.Files;
import java.nio.file.Path;

/** Estado emocional leve, persistido fora dos dados do Pleasure Horizons. */
public final class EmotionState {
    public enum Mood { CALMA, FELIZ, TRISTE, CURIOSA, SURPRESA, IRRITADA, SONOLENTA }

    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private final Path file;
    private final Logger log;
    private Mood mood = Mood.CALMA;
    private int intensity = 20;
    private long changedAt = System.currentTimeMillis();
    private long lastInteraction = System.currentTimeMillis();

    private EmotionState(Logger log, Path file) { this.log = log; this.file = file; }

    public static EmotionState load(Logger log) { return load(log, "jenny"); }

    public static EmotionState load(Logger log, String characterId) {
        String id = characterId == null ? "jenny" : characterId.toLowerCase(java.util.Locale.ROOT)
                .replaceAll("[^a-z0-9_-]", "");
        if (id.isBlank()) id = "jenny";
        Path file = FabricLoader.getInstance().getConfigDir().resolve(
                "jenny".equals(id) ? "jennyai-state.json" : "jennyai-state-" + id + ".json");
        EmotionState state = new EmotionState(log, file);
        if (Files.exists(file)) {
            try (Reader reader = Files.newBufferedReader(file)) {
                Saved saved = GSON.fromJson(reader, Saved.class);
                if (saved != null) {
                    if (saved.mood != null) state.mood = saved.mood;
                    state.intensity = Math.max(0, Math.min(100, saved.intensity));
                    state.changedAt = saved.changedAt;
                    state.lastInteraction = saved.lastInteraction;
                }
            } catch (Exception e) {
                log.warn("[jennyai] estado emocional inválido; usando estado inicial: {}", e.toString());
            }
        }
        return state;
    }

    public synchronized void environment(boolean day, boolean rain, boolean injured, double distance,
                                         int decayMinutes, int reactionIntensity) {
        decay(decayMinutes);
        if (reactionIntensity <= 0) {
            set(Mood.CALMA, 0);
            return;
        }
        if (injured) set(Mood.SURPRESA, scale(65, reactionIntensity));
        else if (distance > 24) set(Mood.TRISTE, scale(30, reactionIntensity));
        else if (rain) set(Mood.CALMA, Math.max(intensity, scale(28, reactionIntensity)));
        else if (!day && System.currentTimeMillis() - lastInteraction > 30 * 60_000L)
            set(Mood.SONOLENTA, scale(35, reactionIntensity));
        else if (day && distance <= 8 && mood == Mood.CALMA) set(Mood.CURIOSA, scale(25, reactionIntensity));
    }

    public synchronized void conversation(String text, int reactionIntensity) {
        lastInteraction = System.currentTimeMillis();
        if (text != null && (text.contains("obrigad") || text.contains("amo") || text.contains("legal")))
            set(Mood.FELIZ, scale(48, reactionIntensity));
        else if (mood == Mood.CALMA || mood == Mood.CURIOSA || intensity < 30)
            set(Mood.CURIOSA, scale(38, reactionIntensity));
    }

    private static int scale(int value, int percent) {
        return value * Math.max(0, Math.min(100, percent)) / 100;
    }

    private void decay(int minutes) {
        long now = System.currentTimeMillis();
        long elapsed = Math.max(0, now - changedAt);
        int steps = (int) (elapsed / (Math.max(1, minutes) * 60_000L));
        if (steps > 0) {
            intensity = Math.max(0, intensity - steps * 5);
            changedAt = now;
            if (intensity == 0) mood = Mood.CALMA;
        }
    }

    private void set(Mood next, int amount) {
        if (amount == 0) {
            mood = Mood.CALMA;
            intensity = 0;
            changedAt = System.currentTimeMillis();
            return;
        }
        if (intensity <= amount || mood != next) {
            mood = next;
            intensity = amount;
            changedAt = System.currentTimeMillis();
        }
    }

    public synchronized Mood mood() { return mood; }
    public synchronized int intensity() { return intensity; }
    public synchronized String prompt() { return "humor: " + mood.name().toLowerCase() + " (intensidade " + intensity + "/100)"; }

    public synchronized void save() {
        try {
            Files.writeString(file, GSON.toJson(new Saved(mood, intensity, changedAt, lastInteraction)));
        } catch (Exception e) {
            log.warn("[jennyai] não consegui salvar o estado emocional: {}", e.toString());
        }
    }

    private record Saved(Mood mood, int intensity, long changedAt, long lastInteraction) {}
}
