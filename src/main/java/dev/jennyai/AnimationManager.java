package dev.jennyai;

import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.MinecraftServer;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.Mob;
import net.minecraft.sounds.SoundEvent;
import net.minecraft.sounds.SoundSource;

import java.util.List;
import java.util.Locale;
import java.util.Random;
import java.util.UUID;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

/** Seleção local de gestos e sons. A bridge continua sendo o único contato com animações do PH. */
public final class AnimationManager {
    public enum Priority { CASUAL, CONTEXTUAL, AI, MANUAL, SCENE }

    private final JennyConfig cfg;
    private final PleasureHorizonsBridge bridge;
    private final Random random = new Random();
    private final ConcurrentMap<UUID, Long> lastGesture = new ConcurrentHashMap<>();
    private final ConcurrentMap<UUID, Long> lastPlayed = new ConcurrentHashMap<>();
    private final ConcurrentMap<UUID, String> lastAnimation = new ConcurrentHashMap<>();
    private final ConcurrentMap<UUID, Priority> lastPriority = new ConcurrentHashMap<>();
    private final Set<String> missingSoundWarnings = ConcurrentHashMap.newKeySet();
    private final ConcurrentMap<UUID, MovementLock> movementLocks = new ConcurrentHashMap<>();

    private record MovementLock(long releaseAt) {}

    public AnimationManager(JennyConfig cfg, PleasureHorizonsBridge bridge) {
        this.cfg = cfg;
        this.bridge = bridge;
    }

    public boolean playContextual(LivingEntity jenny, EmotionState.Mood mood, int intensity) {
        int chance = cfg.gestureFrequencyPercent * Math.max(0, Math.min(100, intensity)) / 100;
        if (!cfg.enableAnimations || !cfg.enableAutoGestures || !roll(chance)) return false;
        long now = System.currentTimeMillis();
        Long last = lastGesture.get(jenny.getUUID());
        if (last != null && now - last < cfg.autoGestureCooldownMs) return false;
        Long anyLast = lastPlayed.get(jenny.getUUID());
        if (anyLast != null && now - anyLast < cfg.animationCooldownMs) return false;
        List<String> candidates = switch (mood) {
            case FELIZ -> List.of("wave", "fortnite");
            case TRISTE, SONOLENTA -> List.of("sit", "crouch_idle");
            case CURIOSA, SURPRESA -> List.of("wave", "wave_idle");
            case IRRITADA, CALMA -> List.of("wave", "crouch_idle");
        };
        List<String> available = candidates.stream()
                .filter(a -> cfg.allowedAnimations.stream().anyMatch(a::equalsIgnoreCase))
                .filter(a -> !a.equalsIgnoreCase(lastAnimation.get(jenny.getUUID()))).toList();
        if (available.isEmpty()) return false;
        String selected = available.get(random.nextInt(available.size()));
        PleasureHorizonsBridge.Result result = bridge.play(jenny, selected);
        if (result != PleasureHorizonsBridge.Result.OK) return false;
        lastGesture.put(jenny.getUUID(), now);
        lastPlayed.put(jenny.getUUID(), now);
        lastAnimation.put(jenny.getUUID(), selected);
        lastPriority.put(jenny.getUUID(), Priority.CONTEXTUAL);
        pauseMovement(jenny, selected);
        return true;
    }

    /** Ponto único para ações manuais e pedidos da IA; a bridge recusa cenas do PH. */
    public PleasureHorizonsBridge.Result playExplicit(LivingEntity jenny, String animation, Priority priority) {
        if (isOverridden(jenny, priority)) return PleasureHorizonsBridge.Result.FAILED;
        PleasureHorizonsBridge.Result result = bridge.play(jenny, animation);
        if (result == PleasureHorizonsBridge.Result.OK) {
            lastPlayed.put(jenny.getUUID(), System.currentTimeMillis());
            lastAnimation.put(jenny.getUUID(), animation);
            lastPriority.put(jenny.getUUID(), priority);
            pauseMovement(jenny, animation);
        }
        return result;
    }

    public PleasureHorizonsBridge.Result stopExplicit(LivingEntity jenny, Priority priority) {
        if (isOverridden(jenny, priority)) return PleasureHorizonsBridge.Result.FAILED;
        PleasureHorizonsBridge.Result result = bridge.stop(jenny);
        if (result == PleasureHorizonsBridge.Result.OK) {
            lastPlayed.put(jenny.getUUID(), System.currentTimeMillis());
            lastPriority.put(jenny.getUUID(), priority);
            restoreMovement(jenny);
        }
        return result;
    }

    /** Para apenas a locomoção enquanto o gesto toca; a IA da entidade continua ativa. */
    private void pauseMovement(LivingEntity entity, String animation) {
        if (!(entity instanceof Mob mob)) return;
        long now = mob.level().getGameTime();
        movementLocks.put(mob.getUUID(), new MovementLock(now + animationDurationTicks(animation)));
        mob.getNavigation().stop();
        mob.setDeltaMovement(mob.getDeltaMovement().multiply(0, 1, 0));
    }

    /** Chamado no fim de cada tick; também desarma o bloqueio se uma cena do PH começar. */
    public void tick(MinecraftServer server) {
        for (var entry : movementLocks.entrySet()) {
            UUID id = entry.getKey();
            Mob mob = null;
            for (ServerLevel level : server.getAllLevels()) {
                if (level.getEntity(id) instanceof Mob found) {
                    mob = found;
                    break;
                }
            }
            if (mob == null) {
                movementLocks.remove(id, entry.getValue());
                continue;
            }

            MovementLock lock = entry.getValue();
            if (Boolean.TRUE.equals(bridge.inScene(mob)) || mob.level().getGameTime() >= lock.releaseAt()) {
                movementLocks.remove(id, lock);
            } else {
                mob.getNavigation().stop();
                mob.setDeltaMovement(mob.getDeltaMovement().multiply(0, 1, 0));
            }
        }
    }

    private void restoreMovement(LivingEntity entity) {
        if (entity != null) movementLocks.remove(entity.getUUID());
    }

    // Tempos aproximados das animações Jenny no pacote padrão do Pleasure Horizons 0.8.2.
    private static int animationDurationTicks(String animation) {
        return switch (animation.toLowerCase(Locale.ROOT)) {
            case "wave" -> 72;
            case "wave_idle" -> 105;
            case "sit" -> 83;
            case "crouch_idle" -> 134;
            case "fortnite" -> 216;
            // Clipes próprios da 2.0.0: 2,8 s e 3,0 s.
            case "first_meet" -> 56;
            case "hug_player" -> 60;
            default -> 100;
        };
    }

    private boolean isOverridden(LivingEntity jenny, Priority incoming) {
        Priority current = lastPriority.get(jenny.getUUID());
        Long at = lastPlayed.get(jenny.getUUID());
        return current != null && current.ordinal() > incoming.ordinal() && at != null
                && System.currentTimeMillis() - at < cfg.animationCooldownMs;
    }

    public void playExpressionSound(LivingEntity jenny, EmotionState.Mood mood, int intensity) {
        int chance = cfg.soundFrequencyPercent * Math.max(0, Math.min(100, intensity)) / 100;
        if (!cfg.enableSounds || !roll(chance) || !(jenny.level() instanceof ServerLevel level)) return;
        String soundPart = switch (mood) {
            case FELIZ -> "giggle";
            case TRISTE, SONOLENTA -> "sigh";
            case IRRITADA -> "hmph";
            case SURPRESA -> "happyoh";
            case CALMA, CURIOSA -> null;
        };
        if (soundPart == null) return;
        ResourceLocation key = BuiltInRegistries.SOUND_EVENT.keySet().stream()
                .filter(id -> id.getNamespace().equals("pleasurehorizons"))
                .filter(id -> id.getPath().toLowerCase(Locale.ROOT).contains(soundPart))
                .sorted().findFirst().orElse(null);
        if (key == null) {
            if (missingSoundWarnings.add(soundPart))
                JennyAi.LOG.warn("[jennyai] som de expressão '{}' não encontrado no registro do Pleasure Horizons.", soundPart);
            return;
        }
        SoundEvent sound = BuiltInRegistries.SOUND_EVENT.getOptional(key).orElse(null);
        if (sound != null) level.playSound(null, jenny.getX(), jenny.getY(), jenny.getZ(), sound,
                SoundSource.NEUTRAL, 0.55F, 0.95F + random.nextFloat() * 0.1F);
    }

    public void rememberExternalAnimation(UUID entity, String animation) {
        if (entity != null && animation != null) lastAnimation.put(entity, animation);
    }

    private boolean roll(int chancePercent) {
        return random.nextInt(100) < Math.max(0, Math.min(100, chancePercent));
    }
}
