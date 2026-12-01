package dev.jennyai;

import net.minecraft.core.BlockPos;
import net.minecraft.core.particles.ParticleTypes;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.sounds.SoundEvents;
import net.minecraft.sounds.SoundSource;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.Mob;
import net.minecraft.world.level.ClipContext;
import net.minecraft.world.level.block.BedBlock;
import net.minecraft.world.level.block.DoorBlock;
import net.minecraft.world.level.block.FenceGateBlock;
import net.minecraft.world.level.block.TrapDoorBlock;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.BedPart;
import net.minecraft.world.level.block.state.properties.DoubleBlockHalf;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;

import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import java.util.UUID;

/**
 * Autonomia local das NPCs: aproximação, primeiro encontro, seguir/ficar, portas,
 * teleporte de segurança, medidores e escolhas. Nenhuma decisão aqui gasta tokens.
 */
public final class NpcAutonomyManager {
    private static final double FOLLOW_DISTANCE = 3.5;
    private static final double TELEPORT_DISTANCE = 24.0;
    private static final double ENTITY_SCAN_RADIUS = 64.0;
    private static final long HINT_COOLDOWN_MS = 180_000L;
    private static final long SAVE_INTERVAL_MS = 300_000L;
    private static final long ROUTINE_MESSAGE_COOLDOWN_MS = 300_000L;
    private static final long ROUTINE_TELEPORT_MS = 20_000L;
    private static final long FIRST_ENCOUNTER_LIMIT_MS = 40_000L;
    private static final long VISIT_LIMIT_MS = 90_000L;
    /** O menu abre ~64 ticks (3,2 s) depois do gesto de primeira interação (clipe de 2,8 s). */
    private static final long FIRST_MEET_MENU_DELAY_MS = 64L * 50L;

    private static final class Encounter {
        final UUID npc;
        final String characterId;
        final long startedAt;
        final boolean visit;
        long lastCheckAt;
        double lastDistance;
        int stuck;
        BlockPos doorPos;
        long firstKnockAt;
        long lastKnockAt;
        int knocks;
        boolean hasHomeAnchor;
        double homeX;
        double homeY;
        double homeZ;

        Encounter(UUID npc, String characterId, long startedAt, double distance, boolean visit) {
            this.npc = npc;
            this.characterId = characterId;
            this.startedAt = startedAt;
            this.lastCheckAt = startedAt;
            this.lastDistance = distance;
            this.visit = visit;
        }
    }

    private record EncounterProfile(double approachDistance, String greetingAnimation) {
    }

    private static final class FollowTracker {
        long lastCheckAt;
        double lastX;
        double lastY;
        double lastZ;
        int stuck;
    }

    private record PendingMenu(String characterId, String notice, long openAt) {
    }

    private final JennyAi plugin;
    private final NpcStateManager states;
    private final Random random = new Random();
    private final Map<UUID, Encounter> encounters = new HashMap<>();
    private final Map<UUID, FollowTracker> followTrackers = new HashMap<>();
    private final Map<UUID, UUID> controllers = new HashMap<>();
    private final Map<UUID, UUID> pendingHugs = new HashMap<>();
    private final Map<UUID, PendingMenu> pendingMenus = new HashMap<>();

    private MinecraftServer server;
    private long lastSaveAt = System.currentTimeMillis();
    private int ticks;

    public NpcAutonomyManager(JennyAi plugin, NpcStateManager states) {
        this.plugin = plugin;
        this.states = states;
    }

    public void tick(MinecraftServer server) {
        this.server = server;
        if (!plugin.config().enableAutonomy) return;

        long now = System.currentTimeMillis();
        tickPendingMenus(now);
        if (++ticks % 5 != 0) {
            if (now - lastSaveAt > SAVE_INTERVAL_MS) {
                states.save();
                lastSaveAt = now;
            }
            return;
        }

        for (ServerPlayer player : server.getPlayerList().getPlayers()) {
            if (player.isSpectator() || !player.isAlive()) continue;
            ServerLevel level = player.serverLevel();
            List<LivingEntity> nearby = level.getEntitiesOfClass(LivingEntity.class,
                    player.getBoundingBox().inflate(ENTITY_SCAN_RADIUS),
                    entity -> plugin.isAnyCharacter(entity));
            nearby.sort(Comparator.comparingDouble(entity -> entity.distanceToSqr(player)));

            for (LivingEntity npc : nearby) {
                String characterId = plugin.characterIdOf(npc);
                if (characterId.isBlank()) continue;
                if (Boolean.TRUE.equals(plugin.bridge().inScene(npc))) continue;

                NpcNeeds needs = states.get(player.getUUID(), characterId);
                double distance = Math.sqrt(npc.distanceToSqr(player));
                boolean privatePlace = isPrivate(player, npc);
                int relationshipLevel = plugin.relationships().snapshot(player.getUUID(), characterId).level();
                boolean sitting = Boolean.TRUE.equals(plugin.bridge().isSitting(npc));
                boolean sleeping = npc.isSleeping();

                double minutes = Math.min(5.0, Math.max(0.0, (now - needs.updatedAt) / 60_000.0));
                if (minutes > 0.01) {
                    needs.tick(minutes, distance, privatePlace, relationshipLevel, sitting, sleeping, now);
                }

                if (!needs.met) {
                    if (encounters.containsKey(player.getUUID())) {
                        tickEncounter(player, npc, characterId, needs, distance, now);
                    } else {
                        startEncounter(player, npc, characterId, needs, distance, now);
                    }
                    continue;
                }

                if (!isController(player, npc)) continue;

                if (tickVisit(player, npc, characterId, needs, distance, now)) continue;
                if (tickRoutine(player, npc, characterId, needs, distance, now)) continue;

                switch (needs.mode) {
                    case "follow" -> tickFollow(player, npc, needs, distance, now);
                    case "stay" -> tickStay(player, npc, needs, now);
                    case "sit" -> tickSit(npc);
                    case "lie" -> tickLie(npc, needs, now);
                    case "come" -> tickCome(player, npc, characterId, needs, distance, now);
                    default -> tickIdle(player, npc, characterId, needs, distance, privatePlace, now);
                }
            }
        }

        encounters.entrySet().removeIf(entry -> {
            Encounter encounter = entry.getValue();
            long limit = encounter.visit ? VISIT_LIMIT_MS : FIRST_ENCOUNTER_LIMIT_MS;
            if (now - encounter.startedAt > limit) return true;
            ServerPlayer player = server.getPlayerList().getPlayer(entry.getKey());
            return player == null || player.serverLevel().getEntity(encounter.npc) == null;
        });

        if (now - lastSaveAt > SAVE_INTERVAL_MS) {
            states.save();
            lastSaveAt = now;
        }
    }

    /**
     * Abre o menu pendente quando o gesto de primeira interação termina. Se a NPC
     * ou o jogador saírem de perto, o menu é descartado sem erro.
     */
    private void tickPendingMenus(long now) {
        if (pendingMenus.isEmpty()) return;
        pendingMenus.entrySet().removeIf(entry -> {
            PendingMenu pending = entry.getValue();
            if (now < pending.openAt()) return false;
            ServerPlayer player = server == null ? null : server.getPlayerList().getPlayer(entry.getKey());
            if (player == null || !player.isAlive()) return true;
            LivingEntity npc = findNearbyCharacter(player, pending.characterId());
            if (npc == null) return true;
            sendMenu(player, npc, pending.characterId(), true, pending.notice());
            return true;
        });
    }

    private LivingEntity findNearbyCharacter(ServerPlayer player, String characterId) {
        return player.serverLevel().getEntitiesOfClass(LivingEntity.class,
                        player.getBoundingBox().inflate(ENTITY_SCAN_RADIUS),
                        entity -> characterId.equals(plugin.characterIdOf(entity)))
                .stream().min(Comparator.comparingDouble(entity -> entity.distanceToSqr(player))).orElse(null);
    }

    public void markMet(ServerPlayer player, String characterId) {
        NpcNeeds needs = states.get(player.getUUID(), characterId);
        if (!needs.met) {
            needs.met = true;
            needs.lastGreetAt = System.currentTimeMillis();
        }
        needs.firstMeetSeen = true;
        pendingMenus.remove(player.getUUID());
        encounters.remove(player.getUUID());
    }

    public void sendMenu(ServerPlayer player, LivingEntity npc, String characterId, boolean open, String notice) {
        NpcNeeds needs = states.get(player.getUUID(), characterId);
        RelationshipManager.Snapshot relationship = plugin.relationships().snapshot(player.getUUID(), characterId);
        boolean sitting = Boolean.TRUE.equals(plugin.bridge().isSitting(npc));
        boolean sleeping = npc.isSleeping();
        boolean inScene = Boolean.TRUE.equals(plugin.bridge().inScene(npc));
        boolean privatePlace = isPrivate(player, npc);
        long now = System.currentTimeMillis();
        ActionContext context = actionContext(player, npc, characterId, needs, relationship, now, inScene, privatePlace);

        int mask = 0;
        StringBuilder reasons = new StringBuilder();
        for (int i = 0; i < JennyMenuActions.ORDER.size(); i++) {
            String action = JennyMenuActions.ORDER.get(i);
            NpcActionGate.Reason reason = NpcActionGate.evaluate(action, context);
            if (reason == null) mask |= 1 << i;
            else reasons.append(action).append('|').append(plugin.msg(player, reason.menuKey())).append('\n');
        }

        if (!net.fabricmc.fabric.api.networking.v1.ServerPlayNetworking.canSend(
                player, JennyMenuSnapshotPayload.TYPE)) return;
        net.fabricmc.fabric.api.networking.v1.ServerPlayNetworking.send(player,
                new JennyMenuSnapshotPayload(characterId, plugin.characterName(characterId), relationship.level(),
                        (int) Math.round(needs.desire), mask, reasons.toString(), sitting, sleeping, open,
                        notice == null ? "" : notice));
    }

    public void handleAction(ServerPlayer player, LivingEntity npc, String characterId, String action) {
        NpcNeeds needs = states.get(player.getUUID(), characterId);
        claim(npc, player);
        long now = System.currentTimeMillis();
        ActionContext sceneContext = ActionContext.builder()
                .inScene(Boolean.TRUE.equals(plugin.bridge().inScene(npc)))
                .posesAvailable(plugin.bridge().posesAvailable(npc))
                .build();
        NpcActionGate.Reason sceneGate = NpcActionGate.evaluate(action, sceneContext);
        if (sceneGate == NpcActionGate.Reason.IN_SCENE
                || sceneGate == NpcActionGate.Reason.POSES_UNAVAILABLE) {
            plugin.sendCharacterReactionKey(player, characterId, sceneGate.actionKey());
            return;
        }
        boolean wasSleeping = npc.isSleeping();
        if (wasSleeping && !JennyMenuActions.LIE.equals(action)
                && !JennyMenuActions.INTIMACY.equals(action)
                && !JennyMenuActions.STATUS.equals(action)) npc.stopSleeping();

        switch (action) {
            case JennyMenuActions.FOLLOW -> {
                needs.mode = "follow";
                needs.hasAnchor = false;
                needs.lastActionAt = now;
                plugin.bridge().setSitting(npc, false);
                plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.follow");
            }
            case JennyMenuActions.STAY -> {
                needs.mode = "stay";
                setAnchor(needs, npc);
                needs.lastActionAt = now;
                plugin.bridge().setSitting(npc, false);
                stop(npc);
                plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.stay");
            }
            case JennyMenuActions.COME -> {
                needs.mode = "come";
                needs.lastActionAt = now;
                plugin.bridge().setSitting(npc, false);
                plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.come");
            }
            case JennyMenuActions.SIT -> {
                boolean sitting = Boolean.TRUE.equals(plugin.bridge().isSitting(npc));
                if (sitting) {
                    needs.mode = "idle";
                    needs.lastActionAt = now;
                    pauseRoutine(needs, now);
                    plugin.bridge().setSitting(npc, false);
                    plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.stood");
                } else {
                    needs.mode = "sit";
                    needs.lastActionAt = now;
                    stop(npc);
                    plugin.bridge().setSitting(npc, true);
                    plugin.playAnimation(npc, characterId, "sit");
                    plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.sit");
                }
            }
            case JennyMenuActions.STAND -> {
                boolean sitting = Boolean.TRUE.equals(plugin.bridge().isSitting(npc));
                needs.mode = "idle";
                needs.lastActionAt = now;
                pauseRoutine(needs, now);
                plugin.bridge().setSitting(npc, false);
                if (wasSleeping) npc.stopSleeping();
                stop(npc);
                plugin.sendCharacterReactionKey(player, characterId,
                        sitting || wasSleeping ? "jennyai.line.stood" : "jennyai.line.stand_already");
            }
            case JennyMenuActions.LIE -> {
                if (npc.isSleeping()) {
                    npc.stopSleeping();
                    needs.mode = "idle";
                    needs.lastActionAt = now;
                    pauseRoutine(needs, now);
                    plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.awake");
                } else {
                    needs.mode = "lie";
                    needs.lastActionAt = now;
                    plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.rest");
                }
            }
            case JennyMenuActions.HUG -> {
                if (npc.distanceToSqr(player) > 16.0) {
                    needs.mode = "come";
                    needs.lastActionAt = now;
                    pendingHugs.put(npc.getUUID(), player.getUUID());
                    plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.come");
                } else {
                    performHug(player, npc, characterId, needs);
                }
            }
            case JennyMenuActions.INTIMACY -> tryIntimacy(player, npc, characterId, needs, now);
            case JennyMenuActions.GIFT -> {
                int points = plugin.giveGiftTo(player, npc, characterId);
                if (points > 0) {
                    needs.addSocial(8);
                    needs.addDesire(6);
                    needs.lastActionAt = now;
                }
            }
            case JennyMenuActions.STATUS -> sendStatus(player, npc, characterId, needs);
            case JennyMenuActions.CHOOSE -> choose(player, npc, characterId, needs);
            default -> { }
        }
    }

    /** Comandos curtos de chat resolvidos localmente, sem chamar o Player2. */
    public boolean handleLocalCommand(ServerPlayer player, LivingEntity npc, String characterId, String text) {
        String normalized = text == null ? "" : text.toLowerCase(Locale.ROOT)
                .replaceAll("[^\\p{L}\\p{N} ]", " ").trim().replaceAll("\\s+", " ");
        if (normalized.isEmpty() || normalized.length() > 48) return false;

        String action = null;
        if (normalized.equals("segue") || normalized.equals("me segue") || normalized.equals("segue me")
                || normalized.equals("vem comigo")) action = JennyMenuActions.FOLLOW;
        else if (normalized.equals("fica") || normalized.equals("fica aqui") || normalized.equals("espera")
                || normalized.equals("espera aqui")) action = JennyMenuActions.STAY;
        else if (normalized.equals("vem") || normalized.equals("vem aqui") || normalized.equals("vem ca")
                || normalized.equals("vem cá")) action = JennyMenuActions.COME;
        else if (normalized.equals("senta") || normalized.equals("senta se") || normalized.equals("senta-se")
                || normalized.equals("senta ai") || normalized.equals("senta aí")) {
            if (Boolean.TRUE.equals(plugin.bridge().isSitting(npc))) {
                plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.already_sitting");
                return true;
            }
            action = JennyMenuActions.SIT;
        } else if (normalized.equals("deita") || normalized.equals("deita se") || normalized.equals("deita-se")
                || normalized.equals("dorme") || normalized.equals("vai dormir")) action = JennyMenuActions.LIE;
        else if (normalized.equals("abraça") || normalized.equals("abraco") || normalized.equals("abraço")
                || normalized.startsWith("me abraca") || normalized.startsWith("me abraça"))
            action = JennyMenuActions.HUG;
        else if (normalized.equals("levanta") || normalized.equals("levanta se") || normalized.equals("em pe")
                || normalized.equals("em pé")) action = JennyMenuActions.STAND;
        else if (normalized.equals("status") || normalized.equals("como voce esta")
                || normalized.equals("como você está")) action = JennyMenuActions.STATUS;

        if (action == null) return false;
        handleAction(player, npc, characterId, action);
        return true;
    }

    private void startEncounter(ServerPlayer player, LivingEntity npc, String characterId,
                                NpcNeeds needs, double distance, long now) {
        if (distance > plugin.config().autonomyRadius) return;
        if (now - needs.lastGreetAt < 120_000L) return;
        if (npc.isSleeping()) return;
        if (Boolean.TRUE.equals(plugin.bridge().inScene(npc))) return;
        if (Boolean.TRUE.equals(plugin.bridge().isSitting(npc))) plugin.bridge().setSitting(npc, false);
        encounters.put(player.getUUID(), new Encounter(npc.getUUID(), characterId, now, distance, false));
        claim(npc, player);
        if (distance > profile(characterId).approachDistance()) navigate(npc, player, 1.1);
    }

    private void tickEncounter(ServerPlayer player, LivingEntity npc, String characterId,
                               NpcNeeds needs, double distance, long now) {
        Encounter encounter = encounters.get(player.getUUID());
        if (encounter == null || !encounter.npc.equals(npc.getUUID())) return;
        EncounterProfile profile = profile(characterId);

        if (encounter.doorPos != null) {
            if (isDoorClosed(npc, encounter.doorPos)) {
                tickDoorWait(player, npc, characterId, needs, encounter, encounter.doorPos, now, false);
                return;
            }
            resetDoorWait(encounter);
        }

        BlockPos door = findBlockingDoor(npc, player);
        if (door != null) {
            encounter.doorPos = door;
            tickDoorWait(player, npc, characterId, needs, encounter, door, now, false);
            return;
        }

        if (distance <= profile.approachDistance()) {
            greet(player, npc, characterId, needs, now);
            return;
        }

        if (now - encounter.startedAt >= 12_000L) {
            greet(player, npc, characterId, needs, now);
            return;
        }

        if (now - encounter.lastCheckAt >= 2_000L) {
            if (distance > encounter.lastDistance - 0.5) encounter.stuck++;
            encounter.lastDistance = distance;
            encounter.lastCheckAt = now;
            if (encounter.stuck >= 4) {
                greet(player, npc, characterId, needs, now);
                return;
            }
        }

        navigate(npc, player, 1.1);
        openNearbyDoors(npc, 3);
    }

    private void greet(ServerPlayer player, LivingEntity npc, String characterId, NpcNeeds needs, long now) {
        finishGreet(player, npc, characterId, needs, now, false);
    }

    private void greetVisit(ServerPlayer player, LivingEntity npc, String characterId, NpcNeeds needs, long now) {
        finishGreet(player, npc, characterId, needs, now, true);
    }

    private void finishGreet(ServerPlayer player, LivingEntity npc, String characterId, NpcNeeds needs,
                             long now, boolean visit) {
        boolean firstMeet = !needs.firstMeetSeen;
        boolean firstMeetPlayed = false;
        needs.met = true;
        if (firstMeet) needs.firstMeetSeen = true;
        needs.lastGreetAt = now;
        needs.mode = "idle";
        if (firstMeet) {
            // Mantém a NPC por perto durante o gesto e a abertura do menu, mesmo perto da hora de dormir.
            needs.routineGraceUntil = Math.max(needs.routineGraceUntil, now + FIRST_MEET_MENU_DELAY_MS + 2_000L);
        }
        if (visit) needs.lastVisitAt = now;
        if (!needs.hasHome) ensureHome(npc, needs);
        if (Boolean.TRUE.equals(plugin.bridge().isSitting(npc))) plugin.bridge().setSitting(npc, false);
        face(npc, player);
        EncounterProfile profile = profile(characterId);
        if (firstMeet) {
            // Gesto próprio da 2.0.0; substitui a saudação padrão para não cortar o clipe.
            firstMeetPlayed = plugin.playScriptedAnimation(npc, characterId, "first_meet");
            if (!firstMeetPlayed && profile.greetingAnimation() != null) {
                plugin.playAnimation(npc, characterId, profile.greetingAnimation());
            }
        } else if (profile.greetingAnimation() != null) {
            plugin.playAnimation(npc, characterId, profile.greetingAnimation());
        }
        String line = visit ? lineFor(player, "jennyai.line.visit.", characterId)
                : lineFor(player, "jennyai.line.greeting.", characterId);
        plugin.sendCharacterReaction(player, characterId, line);
        String notice = visit ? plugin.msg(player, "jennyai.line.visit_notice") : "";
        if (firstMeetPlayed) {
            // O menu espera o gesto terminar; a conversa começa com a NPC ainda na frente do jogador.
            pendingMenus.put(player.getUUID(),
                    new PendingMenu(characterId, notice, now + FIRST_MEET_MENU_DELAY_MS));
        } else {
            sendMenu(player, npc, characterId, true, notice);
        }
        encounters.remove(player.getUUID());
        followTrackers.remove(npc.getUUID());
    }

    /**
     * Visitas agendadas: a NPC vai até a casa do jogador (cama de respawn) em um
     * horário próprio, bate na porta e espera. A visita não substitui comandos
     * explícitos nem cenas ativas.
     */
    private boolean tickVisit(ServerPlayer player, LivingEntity npc, String characterId,
                              NpcNeeds needs, double distance, long now) {
        JennyConfig cfg = plugin.config();
        if (!cfg.enableVisits) {
            if ("visit".equals(needs.mode)) cancelVisit(player, npc, characterId, needs, null);
            return false;
        }
        if ("visit".equals(needs.mode)) {
            tickVisitActive(player, npc, characterId, needs, distance, now);
            return true;
        }
        if (!"idle".equals(needs.mode) || npc.isSleeping()) return false;
        if (encounters.containsKey(player.getUUID())) return false;
        if (!(npc.level() instanceof ServerLevel level)) return false;
        if (!playerAtHome(player)) return false;
        if (!NpcRoutine.isAwakeWindow(level.getDayTime(),
                cfg.routineSleepTime, cfg.routineWakeTime)) return false;

        long day = level.getDayTime() / 24000L;
        if (needs.lastVisitDay == day) return false;
        Integer configured = cfg.visitTimes == null ? null : cfg.visitTimes.get(characterId);
        if (configured == null || configured < 0) return false;
        long timeOfDay = level.getDayTime() % 24000L;
        if (!NpcRoutine.isWithinWindow(timeOfDay, configured, cfg.visitWindowTicks)) return false;
        return startVisit(player, npc, characterId, needs, now, false);
    }

    private void tickVisitActive(ServerPlayer player, LivingEntity npc, String characterId,
                                 NpcNeeds needs, double distance, long now) {
        Encounter encounter = encounters.get(player.getUUID());
        if (encounter == null || !encounter.visit) {
            needs.mode = "idle";
            stop(npc);
            return;
        }
        if (!encounter.hasHomeAnchor) {
            cancelVisit(player, npc, characterId, needs, plugin.msg(player, "jennyai.line.visit_no_home"));
            return;
        }
        double homeRadius = plugin.config().visitHomeRadius;
        if (player.distanceToSqr(encounter.homeX, encounter.homeY, encounter.homeZ)
                > homeRadius * homeRadius) {
            cancelVisit(player, npc, characterId, needs, plugin.msg(player, "jennyai.line.visit_left"));
            return;
        }
        if (now - needs.lastVisitAt > VISIT_LIMIT_MS) {
            cancelVisit(player, npc, characterId, needs, plugin.msg(player, "jennyai.line.visit_bye"));
            return;
        }

        EncounterProfile profile = profile(characterId);
        if (encounter.doorPos != null) {
            if (isDoorClosed(npc, encounter.doorPos)) {
                tickDoorWait(player, npc, characterId, needs, encounter, encounter.doorPos, now, true);
                return;
            }
            resetDoorWait(encounter);
        }
        BlockPos door = findBlockingDoor(npc, player);
        if (door != null) {
            encounter.doorPos = door;
            tickDoorWait(player, npc, characterId, needs, encounter, door, now, true);
            return;
        }
        if (distance <= profile.approachDistance()) {
            greetVisit(player, npc, characterId, needs, now);
            return;
        }
        if (now - encounter.startedAt > 60_000L) {
            cancelVisit(player, npc, characterId, needs, plugin.msg(player, "jennyai.line.visit_bye"));
            return;
        }
        navigate(npc, player, 1.0);
        openNearbyDoors(npc, 3);
        checkStuck(npc, player, distance, now);
    }

    /** Chamado pelo comando /jennyai visita para testar uma visita sem esperar o horário. */
    public boolean forceVisit(ServerPlayer player, LivingEntity npc, String characterId) {
        if (!plugin.config().enableVisits) {
            plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.visit_disabled");
            return false;
        }
        NpcNeeds needs = states.get(player.getUUID(), characterId);
        if (!needs.met) {
            plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.visit_not_met");
            return false;
        }
        if (!"idle".equals(needs.mode) || npc.isSleeping()) {
            plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.visit_busy");
            return false;
        }
        if (encounters.containsKey(player.getUUID())) {
            plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.visit_other");
            return false;
        }
        return startVisit(player, npc, characterId, needs, System.currentTimeMillis(), true);
    }

    private boolean startVisit(ServerPlayer player, LivingEntity npc, String characterId,
                               NpcNeeds needs, long now, boolean forced) {
        if (!(npc.level() instanceof ServerLevel level)) return false;
        BlockPos bed = playerHome(player);
        double homeX;
        double homeY;
        double homeZ;
        if (bed != null) {
            homeX = bed.getX() + 0.5;
            homeY = bed.getY() + 0.5;
            homeZ = bed.getZ() + 0.5;
        } else if (forced) {
            homeX = player.getX();
            homeY = player.getY();
            homeZ = player.getZ();
        } else {
            return false;
        }

        needs.mode = "visit";
        needs.lastVisitDay = level.getDayTime() / 24000L;
        needs.lastVisitAt = now;
        needs.lastActionAt = now;
        Encounter encounter = new Encounter(npc.getUUID(), characterId, now,
                Math.sqrt(npc.distanceToSqr(player)), true);
        encounter.hasHomeAnchor = true;
        encounter.homeX = homeX;
        encounter.homeY = homeY;
        encounter.homeZ = homeZ;
        encounters.put(player.getUUID(), encounter);
        claim(npc, player);

        double teleportDistance = plugin.config().visitTeleportDistance;
        if (npc.distanceToSqr(homeX, homeY, homeZ) > teleportDistance * teleportDistance) {
            teleportNearPoint(npc, homeX, homeY, homeZ, 10.0, 14.0);
        }
        plugin.sendCharacterReaction(player, characterId,
                lineFor(player, "jennyai.line.visit_start.", characterId));
        return true;
    }

    private void cancelVisit(ServerPlayer player, LivingEntity npc, String characterId,
                             NpcNeeds needs, String line) {
        if (line != null && !line.isBlank() && npc.distanceToSqr(player) <= 32.0 * 32.0) {
            plugin.sendCharacterReaction(player, characterId, line);
        }
        needs.mode = "idle";
        needs.lastActionAt = System.currentTimeMillis();
        encounters.remove(player.getUUID());
        followTrackers.remove(npc.getUUID());
        stop(npc);
    }

    private BlockPos playerHome(ServerPlayer player) {
        BlockPos bed = player.getRespawnPosition();
        if (bed == null) return null;
        if (!player.level().dimension().equals(player.getRespawnDimension())) return null;
        return bed;
    }

    private boolean playerAtHome(ServerPlayer player) {
        BlockPos home = playerHome(player);
        if (home == null) return false;
        double radius = plugin.config().visitHomeRadius;
        return player.distanceToSqr(home.getX() + 0.5, home.getY() + 0.5, home.getZ() + 0.5)
                <= radius * radius;
    }

    private static boolean withinVisitWindow(long timeOfDay, int start, int window) {
        return NpcRoutine.isWithinWindow(timeOfDay, start, window);
    }

    private BlockPos findBlockingDoor(LivingEntity npc, ServerPlayer player) {
        if (!(npc.level() instanceof ServerLevel level)) return null;
        Vec3 from = new Vec3(npc.getX(), npc.getEyeY(), npc.getZ());
        Vec3 to = new Vec3(player.getX(), player.getEyeY(), player.getZ());
        BlockHitResult hit = level.clip(new ClipContext(from, to,
                ClipContext.Block.COLLIDER, ClipContext.Fluid.NONE, npc));
        if (hit.getType() != HitResult.Type.BLOCK) return null;
        BlockPos pos = hit.getBlockPos();
        BlockState state = level.getBlockState(pos);
        if (!(state.getBlock() instanceof DoorBlock)) return null;
        if (state.getValue(DoorBlock.OPEN)) return null;
        return pos.immutable();
    }

    private boolean isDoorClosed(LivingEntity npc, BlockPos pos) {
        if (!(npc.level() instanceof ServerLevel level)) return false;
        BlockState state = level.getBlockState(pos);
        return state.getBlock() instanceof DoorBlock && !state.getValue(DoorBlock.OPEN);
    }

    private void resetDoorWait(Encounter encounter) {
        encounter.doorPos = null;
        encounter.firstKnockAt = 0L;
        encounter.lastKnockAt = 0L;
        encounter.knocks = 0;
    }

    private void tickDoorWait(ServerPlayer player, LivingEntity npc, String characterId,
                              NpcNeeds needs, Encounter encounter, BlockPos door, long now, boolean visit) {
        if (!(npc.level() instanceof ServerLevel level)) return;
        BlockState state = level.getBlockState(door);
        if (!(state.getBlock() instanceof DoorBlock) || state.getValue(DoorBlock.OPEN)) {
            resetDoorWait(encounter);
            return;
        }

        double targetX = door.getX() + 0.5;
        double targetZ = door.getZ() + 0.5;
        double dx = targetX - npc.getX();
        double dz = targetZ - npc.getZ();
        if (dx * dx + dz * dz > 6.25) {
            if (encounter.firstKnockAt == 0L && now - encounter.startedAt > 12_000L) {
                teleportNearDoor(npc, targetX, door.getY(), targetZ);
            } else if (npc instanceof Mob mob) {
                mob.getNavigation().moveTo(targetX, door.getY(), targetZ, 1.0);
            }
            return;
        }
        stop(npc);
        face(npc, player);

        EncounterProfile profile = profile(characterId);
        if (encounter.firstKnockAt == 0L) {
            encounter.firstKnockAt = now;
            encounter.lastKnockAt = now;
            encounter.knocks = 1;
            knock(level, door);
            plugin.sendCharacterReaction(player, characterId,
                    lineFor(player, "jennyai.line.door.", characterId));
        } else if (encounter.knocks < 3 && now - encounter.lastKnockAt >= 3_500L) {
            encounter.knocks++;
            encounter.lastKnockAt = now;
            knock(level, door);
        }

        if (now - encounter.firstKnockAt >= 15_000L) {
            if (visit) {
                cancelVisit(player, npc, characterId, needs, plugin.msg(player, "jennyai.line.visit_busy_door"));
            } else {
                openDoor(level, door, state);
                greet(player, npc, characterId, needs, now);
            }
        }
    }

    private void knock(ServerLevel level, BlockPos door) {
        level.playSound(null, door, SoundEvents.STONE_BUTTON_CLICK_ON, SoundSource.BLOCKS, 0.8F, 0.7F);
    }

    private void openDoor(ServerLevel level, BlockPos door, BlockState state) {
        setDoorOpen(level, door, state);
    }

    private boolean teleportNearDoor(LivingEntity npc, double doorX, double doorY, double doorZ) {
        if (!(npc.level() instanceof ServerLevel level)) return false;
        double sideX = npc.getX() - doorX;
        double sideZ = npc.getZ() - doorZ;
        double length = Math.sqrt(sideX * sideX + sideZ * sideZ);
        if (length < 0.01) return false;
        sideX /= length;
        sideZ /= length;

        for (int attempt = 0; attempt < 16; attempt++) {
            double angle = (random.nextDouble() - 0.5) * (Math.PI / 2.0);
            double cos = Math.cos(angle);
            double sin = Math.sin(angle);
            double dirX = sideX * cos - sideZ * sin;
            double dirZ = sideX * sin + sideZ * cos;
            double distance = 1.6 + random.nextDouble() * 0.8;
            double targetX = doorX + dirX * distance;
            double targetZ = doorZ + dirZ * distance;
            BlockPos base = BlockPos.containing(targetX, doorY, targetZ);
            for (int dy = 2; dy >= -3; dy--) {
                BlockPos pos = base.offset(0, dy, 0);
                if (level.isEmptyBlock(pos) && level.isEmptyBlock(pos.above())
                        && !level.isEmptyBlock(pos.below())) {
                    npc.teleportTo(pos.getX() + 0.5, pos.getY(), pos.getZ() + 0.5);
                    stop(npc);
                    return true;
                }
            }
        }
        return false;
    }

    private boolean teleportNearPoint(LivingEntity npc, double x, double y, double z,
                                      double minDistance, double maxDistance) {
        if (!(npc.level() instanceof ServerLevel level)) return false;
        for (int attempt = 0; attempt < 24; attempt++) {
            double angle = random.nextDouble() * Math.PI * 2.0;
            double distance = minDistance + random.nextDouble() * (maxDistance - minDistance);
            double targetX = x + Math.cos(angle) * distance;
            double targetZ = z + Math.sin(angle) * distance;
            BlockPos base = BlockPos.containing(targetX, y, targetZ);
            for (int dy = 3; dy >= -5; dy--) {
                BlockPos pos = base.offset(0, dy, 0);
                if (level.isEmptyBlock(pos) && level.isEmptyBlock(pos.above())
                        && !level.isEmptyBlock(pos.below())) {
                    npc.teleportTo(pos.getX() + 0.5, pos.getY(), pos.getZ() + 0.5);
                    stop(npc);
                    level.sendParticles(ParticleTypes.PORTAL, npc.getX(), npc.getY() + 0.5, npc.getZ(),
                            8, 0.3, 0.3, 0.3, 0.05);
                    return true;
                }
            }
        }
        return false;
    }

    private void tickFollow(ServerPlayer player, LivingEntity npc, NpcNeeds needs, double distance, long now) {
        if (distance > TELEPORT_DISTANCE) {
            teleportNear(npc, player);
            resetFollow(npc);
            return;
        }
        if (distance > FOLLOW_DISTANCE) {
            if (Boolean.TRUE.equals(plugin.bridge().isSitting(npc))) plugin.bridge().setSitting(npc, false);
            navigate(npc, player, 1.0);
            openNearbyDoors(npc, 3);
            checkStuck(npc, player, distance, now);
        } else {
            stop(npc);
            face(npc, player);
            resetFollow(npc);
        }
    }

    private void tickStay(ServerPlayer player, LivingEntity npc, NpcNeeds needs, long now) {
        stop(npc);
        if (!needs.hasAnchor) setAnchor(needs, npc);
        double dx = npc.getX() - needs.anchorX;
        double dz = npc.getZ() - needs.anchorZ;
        if (dx * dx + dz * dz > 36.0) {
            npc.teleportTo(needs.anchorX, needs.anchorY, needs.anchorZ);
            stop(npc);
        }
        face(npc, player);
    }

    private void tickSit(LivingEntity npc) {
        stop(npc);
        if (!plugin.bridge().posesAvailable(npc)) return;
        if (!Boolean.TRUE.equals(plugin.bridge().isSitting(npc))) plugin.bridge().setSitting(npc, true);
    }

    private void tickLie(LivingEntity npc, NpcNeeds needs, long now) {
        stop(npc);
        if (npc.isSleeping()) return;
        if (!(npc.level() instanceof ServerLevel level)) return;
        boolean poses = plugin.bridge().posesAvailable(npc);

        if (level.isDay() && !level.isThundering()) {
            if (poses && !Boolean.TRUE.equals(plugin.bridge().isSitting(npc))) plugin.bridge().setSitting(npc, true);
            return;
        }

        BlockPos bed = findBed(level, npc.blockPosition(), 8);
        if (bed == null) {
            if (poses && !Boolean.TRUE.equals(plugin.bridge().isSitting(npc))) plugin.bridge().setSitting(npc, true);
            return;
        }
        if (poses && Boolean.TRUE.equals(plugin.bridge().isSitting(npc))) plugin.bridge().setSitting(npc, false);
        if (npc.blockPosition().distSqr(bed) <= 4.0) {
            npc.teleportTo(bed.getX() + 0.5, bed.getY() + 0.1, bed.getZ() + 0.5);
            npc.startSleeping(bed);
            stop(npc);
        } else if (now - needs.lastActionAt > 15_000L) {
            npc.teleportTo(bed.getX() + 0.5, bed.getY() + 0.1, bed.getZ() + 0.5);
            npc.startSleeping(bed);
            stop(npc);
        } else {
            if (npc instanceof Mob mob)
                mob.getNavigation().moveTo(bed.getX() + 0.5, bed.getY(), bed.getZ() + 0.5, 1.0);
            openNearbyDoors(npc, 3);
        }
    }

    private void tickCome(ServerPlayer player, LivingEntity npc, String characterId,
                          NpcNeeds needs, double distance, long now) {
        if (distance <= 3.0) {
            stop(npc);
            face(npc, player);
            UUID hugTarget = pendingHugs.remove(npc.getUUID());
            if (hugTarget != null && hugTarget.equals(player.getUUID())) {
                performHug(player, npc, characterId, needs);
            } else {
                needs.mode = "idle";
                plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.arrived");
            }
            return;
        }
        if (now - needs.lastActionAt > 20_000L) {
            teleportNear(npc, player);
            UUID hugTarget = pendingHugs.remove(npc.getUUID());
            if (hugTarget != null && hugTarget.equals(player.getUUID())) {
                performHug(player, npc, characterId, needs);
            } else {
                needs.mode = "idle";
                plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.arrived");
            }
            return;
        }
        navigate(npc, player, 1.1);
        openNearbyDoors(npc, 3);
        checkStuck(npc, player, distance, now);
    }

    /** Impede a rotina de retomar casa/cama por um tempo após um comando explícito de levantar/acordar. */
    private void pauseRoutine(NpcNeeds needs, long now) {
        int graceSeconds = plugin.config().routineResumeGraceSeconds;
        needs.routineGraceUntil = graceSeconds > 0 ? now + graceSeconds * 1000L : 0L;
    }

    /**
     * Rotina local de dia/noite. Só assume o controle quando a NPC está "à vontade";
     * seguir, ficar, sentar, deitar e cenas continuam sendo comandos explícitos do jogador.
     */
    private boolean tickRoutine(ServerPlayer player, LivingEntity npc, String characterId,
                                NpcNeeds needs, double distance, long now) {
        JennyConfig cfg = plugin.config();
        if (!cfg.enableRoutine) {
            if ("home".equals(needs.mode) || "sleep".equals(needs.mode)) {
                needs.mode = "idle";
                if (npc.isSleeping()) npc.stopSleeping();
                stop(npc);
            }
            return false;
        }
        if (!(npc.level() instanceof ServerLevel level)) return false;

        boolean sleepWindow = NpcRoutine.isSleepWindow(level.getDayTime(),
                cfg.routineSleepTime, cfg.routineWakeTime);
        switch (needs.mode) {
            case "home" -> {
                tickGoHome(npc, needs, sleepWindow, now);
                return true;
            }
            case "sleep" -> {
                tickSleepAtHome(player, npc, characterId, needs, distance, sleepWindow, now);
                return true;
            }
            case "idle" -> {
                // Depois de um "Levantar" explícito, a rotina respeita a carência antes de mandá-la deitar de novo.
                if (now < needs.routineGraceUntil) return false;
                if (npc.isSleeping()) {
                    needs.mode = "sleep";
                    needs.lastRoutineAt = now;
                    return true;
                }
                if (!sleepWindow) return false;

                boolean announce = now - needs.lastRoutineAt > ROUTINE_MESSAGE_COOLDOWN_MS;
                ensureHome(npc, needs);
                needs.mode = "home";
                needs.lastActionAt = now;
                needs.lastRoutineAt = now;
                if (announce && distance <= 16.0) {
                    plugin.sendCharacterReaction(player, characterId,
                        lineFor(player, "jennyai.line.home.", characterId));
                }
                return true;
            }
            default -> {
                return false;
            }
        }
    }

    private void tickGoHome(LivingEntity npc, NpcNeeds needs, boolean sleepWindow, long now) {
        if (!sleepWindow) {
            needs.mode = "idle";
            stop(npc);
            return;
        }
        if (!(npc.level() instanceof ServerLevel level)) return;

        ensureHome(npc, needs);
        BlockPos bed = findFreeBed(level, BlockPos.containing(needs.homeX, needs.homeY, needs.homeZ), 6);
        double targetX = bed != null ? bed.getX() + 0.5 : needs.homeX;
        double targetY = bed != null ? bed.getY() + 0.1 : needs.homeY;
        double targetZ = bed != null ? bed.getZ() + 0.5 : needs.homeZ;
        double reach = plugin.config().routineHomeRadius;

        if (npc.distanceToSqr(targetX, targetY, targetZ) <= reach * reach) {
            arriveHome(npc, needs, bed, now);
            return;
        }
        if (now - needs.lastActionAt > ROUTINE_TELEPORT_MS) {
            npc.teleportTo(targetX, targetY, targetZ);
            stop(npc);
            arriveHome(npc, needs, bed, now);
            return;
        }
        if (npc instanceof Mob mob) {
            mob.getNavigation().moveTo(targetX, targetY, targetZ, 1.0);
        }
        openNearbyDoors(npc, 3);
    }

    private void arriveHome(LivingEntity npc, NpcNeeds needs, BlockPos bed, long now) {
        stop(npc);
        needs.mode = "sleep";
        needs.lastActionAt = now;
        if (bed != null) {
            if (Boolean.TRUE.equals(plugin.bridge().isSitting(npc))) plugin.bridge().setSitting(npc, false);
            npc.teleportTo(bed.getX() + 0.5, bed.getY() + 0.1, bed.getZ() + 0.5);
            npc.startSleeping(bed);
            stop(npc);
        } else if (plugin.bridge().posesAvailable(npc)
                && !Boolean.TRUE.equals(plugin.bridge().isSitting(npc))) {
            plugin.bridge().setSitting(npc, true);
        }
    }

    private void tickSleepAtHome(ServerPlayer player, LivingEntity npc, String characterId,
                                 NpcNeeds needs, double distance, boolean sleepWindow, long now) {
        if (!sleepWindow) {
            boolean wasSleeping = npc.isSleeping();
            if (wasSleeping) npc.stopSleeping();
            plugin.bridge().setSitting(npc, false);
            stop(npc);
            needs.mode = "idle";
            needs.lastActionAt = now;
            needs.lastRoutineAt = now;
            if (wasSleeping && distance <= 16.0) {
                plugin.sendCharacterReaction(player, characterId,
                        lineFor(player, "jennyai.line.morning.", characterId));
            }
            return;
        }
        if (npc.isSleeping()) {
            stop(npc);
            return;
        }
        if (!(npc.level() instanceof ServerLevel level)) return;

        ensureHome(npc, needs);
        BlockPos bed = findFreeBed(level, BlockPos.containing(needs.homeX, needs.homeY, needs.homeZ), 6);
        if (bed == null) {
            stop(npc);
            if (plugin.bridge().posesAvailable(npc)
                    && !Boolean.TRUE.equals(plugin.bridge().isSitting(npc))) {
                plugin.bridge().setSitting(npc, true);
            }
            return;
        }
        if (npc.blockPosition().distSqr(bed) <= 9.0) {
            if (Boolean.TRUE.equals(plugin.bridge().isSitting(npc))) plugin.bridge().setSitting(npc, false);
            npc.teleportTo(bed.getX() + 0.5, bed.getY() + 0.1, bed.getZ() + 0.5);
            npc.startSleeping(bed);
            stop(npc);
            return;
        }
        if (now - needs.lastActionAt > ROUTINE_TELEPORT_MS) {
            npc.teleportTo(bed.getX() + 0.5, bed.getY() + 0.1, bed.getZ() + 0.5);
            npc.startSleeping(bed);
            stop(npc);
            return;
        }
        if (npc instanceof Mob mob) {
            mob.getNavigation().moveTo(bed.getX() + 0.5, bed.getY(), bed.getZ() + 0.5, 1.0);
        }
        openNearbyDoors(npc, 3);
    }

    private void ensureHome(LivingEntity npc, NpcNeeds needs) {
        if (!(npc.level() instanceof ServerLevel level)) return;
        String dimension = level.dimension().location().toString();
        if (needs.hasHome && dimension.equals(needs.homeDimension)) return;

        BlockPos bed = findFreeBed(level, npc.blockPosition(), plugin.config().routineBedSearchRadius);
        if (bed != null) {
            needs.homeX = bed.getX() + 0.5;
            needs.homeY = bed.getY() + 0.1;
            needs.homeZ = bed.getZ() + 0.5;
        } else {
            needs.homeX = npc.getX();
            needs.homeY = npc.getY();
            needs.homeZ = npc.getZ();
        }
        needs.homeDimension = dimension;
        needs.hasHome = true;
    }

    /** Status da casa para o comando /jennyai casa. */
    public String homeStatus(ServerPlayer player, LivingEntity npc, String characterId) {
        NpcNeeds needs = states.get(player.getUUID(), characterId);
        if (!needs.hasHome) {
            return plugin.msg(player, "jennyai.home.none", plugin.characterName(characterId));
        }
        String bed = "";
        if (npc.level() instanceof ServerLevel level
                && level.dimension().location().toString().equals(needs.homeDimension)) {
            BlockPos pos = BlockPos.containing(needs.homeX, needs.homeY, needs.homeZ);
            bed = findFreeBed(level, pos, 6) != null
                    ? plugin.msg(player, "jennyai.home.free_bed")
                    : plugin.msg(player, "jennyai.home.no_bed");
        }
        return plugin.msg(player, "jennyai.home.status",
                plugin.characterName(characterId), needs.homeX, needs.homeY, needs.homeZ, bed);
    }

    /** Define a casa no ponto indicado; se houver cama perto, ancora na cama. */
    public void setHome(ServerPlayer player, LivingEntity npc, String characterId, double x, double y, double z) {
        NpcNeeds needs = states.get(player.getUUID(), characterId);
        if (npc.level() instanceof ServerLevel level) {
            BlockPos bed = findFreeBed(level, BlockPos.containing(x, y, z), 8);
            if (bed != null) {
                x = bed.getX() + 0.5;
                y = bed.getY() + 0.1;
                z = bed.getZ() + 0.5;
            }
            needs.homeDimension = level.dimension().location().toString();
        } else {
            needs.homeDimension = "";
        }
        needs.homeX = x;
        needs.homeY = y;
        needs.homeZ = z;
        needs.hasHome = true;
        if (npc.isSleeping()) npc.stopSleeping();
        if ("home".equals(needs.mode) || "sleep".equals(needs.mode)) needs.mode = "idle";
        plugin.bridge().setSitting(npc, false);
        needs.lastRoutineAt = System.currentTimeMillis();
    }

    /** Remove a casa atual; a próxima noite define uma nova automaticamente. */
    public void clearHome(ServerPlayer player, LivingEntity npc, String characterId) {
        NpcNeeds needs = states.get(player.getUUID(), characterId);
        needs.hasHome = false;
        needs.homeDimension = "";
        if (npc.isSleeping()) npc.stopSleeping();
        if ("home".equals(needs.mode) || "sleep".equals(needs.mode)) needs.mode = "idle";
        plugin.bridge().setSitting(npc, false);
    }

    private void tickIdle(ServerPlayer player, LivingEntity npc, String characterId, NpcNeeds needs,
                          double distance, boolean privatePlace, long now) {
        if (distance > 16.0) return;
        if (now - needs.lastHintAt < HINT_COOLDOWN_MS) return;

        if (needs.energy < 18.0) {
            needs.lastHintAt = now;
            needs.mode = "lie";
            needs.lastActionAt = now;
            plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.sleepy");
            return;
        }
        if (needs.social < 20.0) {
            needs.lastHintAt = now;
            needs.mode = "come";
            needs.lastActionAt = now;
            plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.missed_you");
            return;
        }
        if (needs.desire > 65.0 && privatePlace) {
            needs.lastHintAt = now;
            plugin.sendCharacterReaction(player, characterId,
                    lineFor(player, "jennyai.line.desire.", characterId));
            plugin.playAnimation(npc, characterId, "fhappy");
            return;
        }
        if (needs.fun < 20.0) {
            needs.lastHintAt = now;
            needs.mode = "follow";
            needs.lastActionAt = now;
            plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.bored");
        }
    }

    private void performHug(ServerPlayer player, LivingEntity npc, String characterId, NpcNeeds needs) {
        faceBody(npc, player);
        face(npc, player);
        stop(npc);
        boolean scripted = plugin.playScriptedAnimation(npc, characterId, "hug_player");
        if (!scripted) {
            String animation = switch (characterId) {
                case "mika" -> "hug";
                case "jenny", "bia" -> "fhappy";
                case "lucy" -> "wave";
                default -> null;
            };
            if (animation != null) plugin.playAnimation(npc, characterId, animation);
        }
        if (npc.level() instanceof ServerLevel level) {
            level.sendParticles(ParticleTypes.HEART, npc.getX(), npc.getY() + 1.6, npc.getZ(),
                    6, 0.35, 0.35, 0.35, 0.01);
        }
        needs.addSocial(12.0);
        needs.addDesire(8.0);
        needs.lastActionAt = System.currentTimeMillis();
        needs.mode = "idle";
        plugin.sendCharacterReaction(player, characterId,
                lineFor(player, "jennyai.line.hug.", characterId));
    }

    /** Reinicia o primeiro encontro para testar o gesto sem criar um mundo novo. */
    public boolean resetFirstMeet(ServerPlayer player, LivingEntity npc, String characterId) {
        NpcNeeds needs = states.get(player.getUUID(), characterId);
        needs.met = false;
        needs.firstMeetSeen = false;
        needs.mode = "idle";
        needs.lastGreetAt = 0L;
        pendingHugs.remove(npc.getUUID());
        pendingMenus.remove(player.getUUID());
        encounters.remove(player.getUUID());
        followTrackers.remove(npc.getUUID());
        if (npc.isSleeping()) npc.stopSleeping();
        plugin.bridge().setSitting(npc, false);
        stop(npc);
        plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.first_meet_reset");
        return true;
    }

    /** Demonstra o gesto de primeira interação sem alterar o estado salvo. */
    public boolean demoFirstMeet(ServerPlayer player, LivingEntity npc, String characterId) {
        face(npc, player);
        stop(npc);
        boolean played = plugin.playScriptedAnimation(npc, characterId, "first_meet");
        pendingMenus.put(player.getUUID(), new PendingMenu(characterId,
                plugin.msg(player, "jennyai.line.demo_first_meet"),
                System.currentTimeMillis() + FIRST_MEET_MENU_DELAY_MS));
        return played;
    }

    /** Demonstra o abraço sem alterar o relacionamento. */
    public boolean demoHug(ServerPlayer player, LivingEntity npc, String characterId) {
        performHug(player, npc, characterId, states.get(player.getUUID(), characterId));
        return true;
    }

    private void tryIntimacy(ServerPlayer player, LivingEntity npc, String characterId, NpcNeeds needs, long now) {
        RelationshipManager.Snapshot relationship = plugin.relationships().snapshot(player.getUUID(), characterId);
        boolean inScene = Boolean.TRUE.equals(plugin.bridge().inScene(npc));
        boolean privatePlace = isPrivate(player, npc);
        ActionContext context = actionContext(player, npc, characterId, needs, relationship, now, inScene, privatePlace);

        NpcActionGate.Reason reason = NpcActionGate.evaluate(JennyMenuActions.INTIMACY, context);
        if (reason != null) {
            plugin.sendCharacterReactionKey(player, characterId, reason.actionKey());
            return;
        }
        if (plugin.sceneConsents().request(player.getUUID(), npc.getUUID(), now)
                != SceneConsentManager.Result.CREATED) {
            plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.intimacy_invite_exists");
            return;
        }
        if (plugin.sceneConsents().consentFromJenny(player.getUUID(), now)
                != SceneConsentManager.Result.CREATED) {
            plugin.sceneConsents().decline(player.getUUID(), now);
            plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.intimacy_failed");
            return;
        }

        needs.desire = Math.max(0.0, needs.desire - 35.0);
        needs.lastIntimacyAt = now;
        needs.addSocial(15.0);
        needs.mode = "idle";
        plugin.bridge().setSitting(npc, false);
        plugin.sendCharacterReaction(player, characterId,
                lineFor(player, "jennyai.line.intimacy.", characterId));
        plugin.startConsensualScene(player, npc, characterId);
    }

    private void choose(ServerPlayer player, LivingEntity npc, String characterId, NpcNeeds needs) {
        long now = System.currentTimeMillis();
        boolean privatePlace = isPrivate(player, npc);
        int level = plugin.relationships().snapshot(player.getUUID(), characterId).level();

        if (needs.energy < 25.0) {
            needs.mode = "lie";
            needs.lastActionAt = now;
            plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.choose_rest");
        } else if (needs.social < 30.0) {
            if (npc.distanceToSqr(player) > 16.0) {
                needs.mode = "come";
                needs.lastActionAt = now;
                plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.choose_come");
            } else {
                performHug(player, npc, characterId, needs);
            }
        } else if (needs.desire > 65.0 && privatePlace && level >= 2) {
            needs.lastHintAt = now;
            plugin.sendCharacterReaction(player, characterId,
                    lineFor(player, "jennyai.line.desire.", characterId));
            plugin.playAnimation(npc, characterId, "fhappy");
        } else if (needs.fun < 30.0) {
            needs.mode = "follow";
            needs.lastActionAt = now;
            plugin.sendCharacterReactionKey(player, characterId, "jennyai.line.choose_follow");
        } else {
            needs.addSocial(4.0);
            needs.addFun(4.0);
            plugin.sendCharacterReaction(player, characterId,
                lineFor(player, "jennyai.line.choose.", characterId));
        }
    }

    private void sendStatus(ServerPlayer player, LivingEntity npc, String characterId, NpcNeeds needs) {
        RelationshipManager.Snapshot relationship = plugin.relationships().snapshot(player.getUUID(), characterId);
        String modeKey = switch (needs.mode) {
            case "follow" -> "jennyai.status.mode.follow";
            case "stay" -> "jennyai.status.mode.stay";
            case "sit" -> "jennyai.status.mode.sit";
            case "lie" -> npc.isSleeping() ? "jennyai.status.mode.sleeping" : "jennyai.status.mode.resting";
            case "come" -> "jennyai.status.mode.come";
            case "home" -> "jennyai.status.mode.home";
            case "sleep" -> npc.isSleeping()
                    ? "jennyai.status.mode.sleeping_home" : "jennyai.status.mode.resting_home";
            case "visit" -> "jennyai.status.mode.visit";
            default -> "jennyai.status.mode.idle";
        };
        String text = plugin.msg(player, "jennyai.status.text",
                RelationshipManager.levelName(relationship.level(), plugin.languageFor(player)),
                relationship.progress(), needs.energy, needs.social, needs.fun, needs.desire,
                plugin.msg(player, modeKey));
        plugin.sendCharacterReaction(player, characterId, text);
    }

    private ActionContext actionContext(ServerPlayer player, LivingEntity npc, String characterId, NpcNeeds needs,
                                        RelationshipManager.Snapshot relationship, long now,
                                        boolean inScene, boolean privatePlace) {
        return ActionContext.builder()
                .relationshipLevel(relationship.level())
                .proposalPending(relationship.proposalPending())
                .scenesEnabled(plugin.config().enablePleasureHorizonsScenes)
                .inScene(inScene)
                .sleeping(npc.isSleeping())
                .distanceSquared(npc.distanceToSqr(player))
                .now(now)
                .lastIntimacyAt(needs.lastIntimacyAt)
                .privatePlace(privatePlace)
                .desire(needs.desire)
                .sceneInvitePending(plugin.sceneConsents().jennyForPlayer(player.getUUID(), now) != null)
                .giftPoints(JennyAi.giftPoints(player.getMainHandItem(), characterId))
                .posesAvailable(plugin.bridge().posesAvailable(npc))
                .build();
    }

    public boolean isPrivate(ServerPlayer player, LivingEntity npc) {
        ServerLevel level = player.serverLevel();
        for (ServerPlayer other : level.players()) {
            if (other != player && other.distanceToSqr(npc) < 256.0) return false;
        }
        boolean indoors = !level.canSeeSkyFromBelowWater(player.blockPosition());
        boolean bedNearby = findBed(level, npc.blockPosition(), 4) != null;
        return indoors || bedNearby || level.isNight();
    }

    public static BlockPos findBed(ServerLevel level, BlockPos center, int radius) {
        return findBed(level, center, radius, false);
    }

    private static BlockPos findFreeBed(ServerLevel level, BlockPos center, int radius) {
        return findBed(level, center, radius, true);
    }

    private static BlockPos findBed(ServerLevel level, BlockPos center, int radius, boolean freeOnly) {
        BlockPos best = null;
        double bestDistance = Double.MAX_VALUE;
        for (BlockPos pos : BlockPos.betweenClosed(center.offset(-radius, -3, -radius),
                center.offset(radius, 3, radius))) {
            BlockState state = level.getBlockState(pos);
            if (!(state.getBlock() instanceof BedBlock)) continue;
            if (state.getValue(BedBlock.PART) != BedPart.HEAD) continue;
            if (freeOnly && state.getValue(BedBlock.OCCUPIED)) continue;
            double distance = pos.distSqr(center);
            if (distance < bestDistance) {
                bestDistance = distance;
                best = pos.immutable();
            }
        }
        return best;
    }

    private void openNearbyDoors(LivingEntity npc, int radius) {
        if (!(npc.level() instanceof ServerLevel level)) return;
        BlockPos center = npc.blockPosition();
        for (BlockPos pos : BlockPos.betweenClosed(center.offset(-radius, -1, -radius),
                center.offset(radius, 2, radius))) {
            BlockState state = level.getBlockState(pos);
            String blockId = BuiltInRegistries.BLOCK.getKey(state.getBlock()).getPath();
            if (blockId.startsWith("iron_")) continue;

            if (state.getBlock() instanceof DoorBlock && !state.getValue(DoorBlock.OPEN)) {
                setDoorOpen(level, pos, state);
            } else if (state.getBlock() instanceof FenceGateBlock && !state.getValue(FenceGateBlock.OPEN)) {
                level.setBlock(pos, state.setValue(FenceGateBlock.OPEN, true), 10);
                level.playSound(null, pos, SoundEvents.FENCE_GATE_OPEN, SoundSource.BLOCKS, 0.7F, 1.0F);
            } else if (state.getBlock() instanceof TrapDoorBlock && !state.getValue(TrapDoorBlock.OPEN)) {
                level.setBlock(pos, state.setValue(TrapDoorBlock.OPEN, true), 10);
            }
        }
    }

    /** Abre as duas metades da porta; a metade de cima não recebe atualização de vizinho com a flag usada. */
    private void setDoorOpen(ServerLevel level, BlockPos pos, BlockState state) {
        level.setBlock(pos, state.setValue(DoorBlock.OPEN, true), 10);
        BlockPos other = state.getValue(DoorBlock.HALF) == DoubleBlockHalf.LOWER ? pos.above() : pos.below();
        BlockState otherState = level.getBlockState(other);
        if (otherState.getBlock() == state.getBlock() && otherState.hasProperty(DoorBlock.OPEN)) {
            level.setBlock(other, otherState.setValue(DoorBlock.OPEN, true), 10);
        }
        level.playSound(null, pos, SoundEvents.WOODEN_DOOR_OPEN, SoundSource.BLOCKS, 0.7F, 1.0F);
    }

    private void navigate(LivingEntity npc, ServerPlayer player, double speed) {
        if (npc instanceof Mob mob) mob.getNavigation().moveTo(player, speed);
    }

    private void stop(LivingEntity npc) {
        if (npc instanceof Mob mob) {
            mob.getNavigation().stop();
            mob.setDeltaMovement(mob.getDeltaMovement().multiply(0.0, 1.0, 0.0));
        }
    }

    private void face(LivingEntity npc, ServerPlayer player) {
        if (npc instanceof Mob mob) mob.getLookControl().setLookAt(player, 30.0F, 30.0F);
    }

    /** Vira o corpo inteiro para o jogador; usado no abraço para os braços envolverem de frente. */
    private void faceBody(LivingEntity npc, ServerPlayer player) {
        double dx = player.getX() - npc.getX();
        double dz = player.getZ() - npc.getZ();
        if (dx * dx + dz * dz < 1.0e-4) return;
        float yaw = (float) (Math.toDegrees(Math.atan2(dz, dx)) - 90.0);
        npc.setYRot(yaw);
        npc.setYHeadRot(yaw);
        npc.yBodyRot = yaw;
    }

    private void checkStuck(LivingEntity npc, ServerPlayer player, double distance, long now) {
        FollowTracker tracker = followTrackers.computeIfAbsent(npc.getUUID(), ignored -> new FollowTracker());
        if (tracker.lastCheckAt == 0L) {
            tracker.lastCheckAt = now;
            tracker.lastX = npc.getX();
            tracker.lastY = npc.getY();
            tracker.lastZ = npc.getZ();
            return;
        }
        if (now - tracker.lastCheckAt < 2_000L) return;

        double moved = Math.sqrt(npc.distanceToSqr(tracker.lastX, tracker.lastY, tracker.lastZ));
        tracker.lastCheckAt = now;
        tracker.lastX = npc.getX();
        tracker.lastY = npc.getY();
        tracker.lastZ = npc.getZ();

        if (moved < 0.5 && distance > 4.0) {
            tracker.stuck++;
            if (tracker.stuck >= 3) {
                teleportNear(npc, player);
                tracker.stuck = 0;
            }
        } else {
            tracker.stuck = 0;
        }
    }

    private boolean teleportNear(LivingEntity npc, ServerPlayer player) {
        if (!(npc.level() instanceof ServerLevel level)) return false;
        for (int attempt = 0; attempt < 20; attempt++) {
            double angle = random.nextDouble() * Math.PI * 2.0;
            double distance = 1.5 + random.nextDouble() * 2.5;
            double x = player.getX() + Math.cos(angle) * distance;
            double z = player.getZ() + Math.sin(angle) * distance;
            BlockPos base = BlockPos.containing(x, player.getY(), z);
            for (int dy = 2; dy >= -4; dy--) {
                BlockPos pos = base.offset(0, dy, 0);
                if (level.isEmptyBlock(pos) && level.isEmptyBlock(pos.above())
                        && !level.isEmptyBlock(pos.below())) {
                    npc.teleportTo(pos.getX() + 0.5, pos.getY(), pos.getZ() + 0.5);
                    stop(npc);
                    level.sendParticles(ParticleTypes.PORTAL, npc.getX(), npc.getY() + 0.5, npc.getZ(),
                            8, 0.3, 0.3, 0.3, 0.05);
                    return true;
                }
            }
        }
        npc.teleportTo(player.getX(), player.getY(), player.getZ());
        stop(npc);
        return true;
    }

    private void resetFollow(LivingEntity npc) {
        followTrackers.remove(npc.getUUID());
    }

    private void setAnchor(NpcNeeds needs, LivingEntity npc) {
        needs.anchorX = npc.getX();
        needs.anchorY = npc.getY();
        needs.anchorZ = npc.getZ();
        needs.hasAnchor = true;
    }

    private void claim(LivingEntity npc, ServerPlayer player) {
        controllers.put(npc.getUUID(), player.getUUID());
    }

    private boolean isController(ServerPlayer player, LivingEntity npc) {
        UUID current = controllers.get(npc.getUUID());
        if (current == null || current.equals(player.getUUID())) {
            controllers.put(npc.getUUID(), player.getUUID());
            return true;
        }
        if (server == null) return false;
        ServerPlayer other = server.getPlayerList().getPlayer(current);
        if (other == null || other.serverLevel() != npc.level() || other.distanceToSqr(npc) > 48.0 * 48.0) {
            controllers.put(npc.getUUID(), player.getUUID());
            return true;
        }
        return false;
    }

    /**
     * Encenação de chegada por personagem. As animações são apenas as já validadas
     * em allowedAnimationsFor; se a bridge recusar, a fala e o menu continuam.
     */
    private static EncounterProfile profile(String characterId) {
        return switch (characterId) {
            case "jenny" -> new EncounterProfile(3.5, "wave");
            case "mika" -> new EncounterProfile(4.0, "crouch_idle");
            case "lucy" -> new EncounterProfile(3.0, "wave");
            case "bia" -> new EncounterProfile(3.0, "fhappy");
            case "slime" -> new EncounterProfile(2.5, "sit");
            case "galath" -> new EncounterProfile(4.5, "crouchidle");
            default -> new EncounterProfile(4.0, null);
        };
    }

    private String lineFor(ServerPlayer player, String prefix, String characterId) {
        return plugin.msg(player, lineKey(prefix, characterId));
    }

    private static String lineKey(String prefix, String characterId) {
        return switch (characterId) {
            case "jenny", "mika", "lucy", "bia", "slime", "galath" -> prefix + characterId;
            default -> prefix + "generic";
        };
    }
}
