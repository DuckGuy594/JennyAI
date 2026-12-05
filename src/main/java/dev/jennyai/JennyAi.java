package dev.jennyai;

import com.google.gson.JsonArray;
import com.mojang.brigadier.arguments.StringArgumentType;
import com.mojang.brigadier.exceptions.CommandSyntaxException;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.loader.api.FabricLoader;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerTickEvents;
import net.fabricmc.fabric.api.message.v1.ServerMessageEvents;
import net.fabricmc.fabric.api.networking.v1.PayloadTypeRegistry;
import net.fabricmc.fabric.api.networking.v1.ServerPlayConnectionEvents;
import net.fabricmc.fabric.api.networking.v1.ServerPlayNetworking;
import net.minecraft.ChatFormatting;
import net.minecraft.commands.CommandSourceStack;
import net.minecraft.commands.Commands;
import net.minecraft.commands.SharedSuggestionProvider;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.storage.LevelResource;
import net.minecraft.world.phys.AABB;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Liga a Jenny (pleasurehorizons:custom_girl com MasterGirlID = "jenny") ao Player2.
 * Quem fala no chat perto dela é ouvido; a resposta volta ao chat. Não usa classes internas do Pleasure Horizons.
 * Versão com mappings da Mojang (Minecraft 1.21.1).
 */
public class JennyAi implements ModInitializer {
    private static final String GIRL_TYPE = "pleasurehorizons:custom_girl";
    public static final Logger LOG = LoggerFactory.getLogger("jennyai");
    private JennyConfig cfg;
    private Player2Client p2;
    private volatile MinecraftServer server;

    private final Map<UUID, String> entityToNpc = new ConcurrentHashMap<>();
    private final Map<String, UUID> npcToEntity = new ConcurrentHashMap<>();
    private final Map<UUID, Long> lastChat = new ConcurrentHashMap<>();
    private final Map<UUID, String> clientLanguages = new ConcurrentHashMap<>();
    private final Map<String, JennyLang> npcLanguages = new ConcurrentHashMap<>();
    private final Map<String, ConcurrentLinkedQueue<Long>> pendingChatStartedAt = new ConcurrentHashMap<>();
    private final Map<UUID, Object> npcChatLocks = new ConcurrentHashMap<>();
    private volatile long lastNotice = 0;
    private final Map<UUID, Long> lastAnim = new ConcurrentHashMap<>();
    private final Map<UUID, Float> lastPlayerHealth = new ConcurrentHashMap<>();
    private final Map<UUID, Long> lastPlayerDamage = new ConcurrentHashMap<>();

    // Adaptador do Pleasure Horizons (animações). Se falhar, só as animações ficam indisponíveis.
    private final PleasureHorizonsBridge bridge = new PleasureHorizonsBridge(LOG);
    // Morph do Pleasure Horizons por comando; independente das animações das NPCs.
    private final PleasureHorizonsMorph morph = new PleasureHorizonsMorph(LOG);
    private final Map<String, EmotionState> emotions = new ConcurrentHashMap<>();
    private RelationshipManager relationships;
    private final SceneConsentManager sceneConsents = new SceneConsentManager();
    private AnimationManager animations;
    private NpcStateManager npcStates;
    private NpcAutonomyManager autonomy;

    // Até três NPCs diferentes podem conversar em paralelo; cada NPC mantém sua própria ordem de mensagens.
    private volatile ExecutorService io = createIoExecutor();
    private volatile ExecutorService voiceIo = createVoiceIoExecutor();

    private static ExecutorService createIoExecutor() {
        return Executors.newFixedThreadPool(3, r -> {
            Thread t = new Thread(r, "jennyai-io");
            t.setDaemon(true);
            return t;
        });
    }

    private static ExecutorService createVoiceIoExecutor() {
        return Executors.newSingleThreadExecutor(r -> {
            Thread t = new Thread(r, "jennyai-voice");
            t.setDaemon(true);
            return t;
        });
    }

    @Override
    public void onInitialize() {
        cfg = JennyConfig.load(LOG);
        JennyCharacterCatalog.all().forEach(character ->
                emotions.put(character.id(), EmotionState.load(LOG, character.id())));
        animations = new AnimationManager(cfg, bridge);
        p2 = new Player2Client(cfg.baseUrl, cfg.gameId, cfg.gameKey, cfg.debug, LOG);
        registerSettingsNetworking();
        registerRelationshipNetworking();
        registerMenuNetworking();

        // Smoke test da bridge no login: se houver uma NPC por perto, verifica os métodos
        // antes de qualquer pose. Se não houver, a verificação acontece no primeiro contato.
        ServerPlayConnectionEvents.JOIN.register((handler, sender, s) -> {
            ServerPlayer player = handler.getPlayer();
            s.execute(() -> {
                if (npcStates != null) npcStates.touchPlayer(player.getUUID());
                probeNearbyBridge(player);
            });
        });
        ServerPlayConnectionEvents.DISCONNECT.register((handler, s) -> {
            clientLanguages.remove(handler.getPlayer().getUUID());
            if (npcStates != null) npcStates.save();
        });

        ServerLifecycleEvents.SERVER_STARTED.register(s -> {
            if (io.isShutdown()) {
                io = createIoExecutor();
                LOG.info("[jennyai] executor de conversa recriado para o novo mundo.");
            }
            if (voiceIo.isShutdown()) {
                voiceIo = createVoiceIoExecutor();
                LOG.info("[jennyai] executor de voz recriado para o novo mundo.");
            }
            server = s;
            relationships = RelationshipManager.load(LOG, s.getWorldPath(LevelResource.ROOT));
            npcStates = NpcStateManager.load(LOG, s.getWorldPath(LevelResource.ROOT));
            autonomy = new NpcAutonomyManager(this, npcStates);
        });
        ServerTickEvents.END_SERVER_TICK.register(s -> {
            animations.tick(s);
            if (autonomy != null) autonomy.tick(s);
            long now = System.currentTimeMillis();
            for (ServerPlayer player : s.getPlayerList().getPlayers()) {
                Float previous = lastPlayerHealth.put(player.getUUID(), player.getHealth());
                if (previous != null && player.getHealth() < previous - 0.01F)
                    lastPlayerDamage.put(player.getUUID(), now);
            }
        });
        ServerLifecycleEvents.SERVER_STOPPING.register(s -> {
            p2.shutdown();
            io.shutdownNow();
            voiceIo.shutdownNow();
            emotions.values().forEach(EmotionState::save);
            relationships.save();
            if (npcStates != null) npcStates.save();
            autonomy = null;
            npcStates = null;
            entityToNpc.values().forEach(p2::kill);
            entityToNpc.clear();
            npcToEntity.clear();
            npcLanguages.clear();
            clientLanguages.clear();
            server = null;
        });
        ServerMessageEvents.CHAT_MESSAGE.register((message, sender, params) ->
                onChat(sender, message.signedContent()));
        registerCommands();
        LOG.info("[jennyai] pronto. Fale no chat perto da Jenny ({} blocos).", cfg.hearingRadius);
    }

    private void registerSettingsNetworking() {
        PayloadTypeRegistry.playC2S().register(JennySettingsPayload.TYPE, JennySettingsPayload.CODEC);
        PayloadTypeRegistry.playC2S().register(JennyLanguagePayload.TYPE, JennyLanguagePayload.CODEC);
        PayloadTypeRegistry.playS2C().register(JennySettingsSnapshotPayload.TYPE, JennySettingsSnapshotPayload.CODEC);
        PayloadTypeRegistry.playS2C().register(JennyVoicePayload.TYPE, JennyVoicePayload.CODEC);
        ServerPlayNetworking.registerGlobalReceiver(JennySettingsPayload.TYPE,
                (payload, context) -> handleSettingsPayload(context.player(), payload));
        ServerPlayNetworking.registerGlobalReceiver(JennyLanguagePayload.TYPE,
                (payload, context) -> {
                    UUID playerId = context.player().getUUID();
                    String previous = clientLanguages.put(playerId,
                            JennyLang.fromCode(payload.languageCode()).code());
                    if (previous != null && !previous.equals(clientLanguages.get(playerId))
                            && JennyLang.AUTO.equalsIgnoreCase(cfg.aiLanguage)) {
                        resetNpcSessions();
                    }
                });
    }

    private void registerRelationshipNetworking() {
        PayloadTypeRegistry.playC2S().register(JennyRelationshipPayload.TYPE, JennyRelationshipPayload.CODEC);
        PayloadTypeRegistry.playS2C().register(JennyRelationshipSnapshotPayload.TYPE,
                JennyRelationshipSnapshotPayload.CODEC);
        ServerPlayNetworking.registerGlobalReceiver(JennyRelationshipPayload.TYPE,
                (payload, context) -> handleRelationshipPayload(context.player(), payload));
    }

    private void registerMenuNetworking() {
        PayloadTypeRegistry.playC2S().register(JennyMenuActionPayload.TYPE, JennyMenuActionPayload.CODEC);
        PayloadTypeRegistry.playS2C().register(JennyMenuSnapshotPayload.TYPE, JennyMenuSnapshotPayload.CODEC);
        ServerPlayNetworking.registerGlobalReceiver(JennyMenuActionPayload.TYPE,
                (payload, context) -> handleMenuAction(context.player(), payload));
    }

    private void handleMenuAction(ServerPlayer player, JennyMenuActionPayload payload) {
        if (autonomy == null) return;
        String action = payload.action() == null ? "" : payload.action().trim().toLowerCase(Locale.ROOT);
        if ("open".equals(action)) {
            LivingEntity npc = findNearestCharacter(player, cfg.menuRadius);
            if (npc == null) {
                player.sendSystemMessage(Component.literal("[JennyAI] " + msg(player, "jennyai.msg.no_npc_near"))
                        .withStyle(ChatFormatting.GRAY));
                return;
            }
            String characterId = characterIdOf(npc);
            autonomy.markMet(player, characterId);
            autonomy.sendMenu(player, npc, characterId, true, "");
            return;
        }

        String characterId = JennyCharacterCatalog.byId(payload.characterId())
                .map(JennyCharacterCatalog.Definition::id).orElse("");
        if (characterId.isBlank()) return;
        LivingEntity npc = findCharacter(player, characterId);
        if (npc == null) {
            sendCharacterReactionKey(player, characterId, "jennyai.msg.need_nearby");
            return;
        }
        autonomy.handleAction(player, npc, characterId, action);
    }

    private LivingEntity findNearestCharacter(ServerPlayer player, double radius) {
        AABB box = player.getBoundingBox().inflate(radius);
        return player.serverLevel().getEntitiesOfClass(LivingEntity.class, box,
                        this::isAnyCharacter)
                .stream().min(Comparator.comparingDouble(entity -> entity.distanceToSqr(player))).orElse(null);
    }

    boolean isAnyCharacter(LivingEntity entity) {
        if (entity == null) return false;
        if (JennyCharacterCatalog.fromEntity(entity).isPresent()) return true;
        return GIRL_TYPE.equals(BuiltInRegistries.ENTITY_TYPE.getKey(entity.getType()).toString())
                && cfg.girlId.equals(nbtOf(entity).getString("MasterGirlID"));
    }

    private void handleRelationshipPayload(ServerPlayer player, JennyRelationshipPayload payload) {
        String characterId = JennyCharacterCatalog.byId(payload.characterId())
                .map(JennyCharacterCatalog.Definition::id).orElse("");
        if (characterId.isBlank()) return;
        String notice = "";
        if (!"get".equals(payload.action()) && findCharacter(player, characterId) == null) {
            sendRelationshipSnapshot(player, characterId, msg(player, "jennyai.msg.rel.need_nearby",
                    JennyCharacterCatalog.byId(characterId).orElseThrow().displayName()));
            return;
        }
        JennyLang lang = languageFor(player);
        RelationshipManager.Decision decision = switch (payload.action()) {
            case "accept" -> relationships.accept(player.getUUID(), characterId, lang);
            case "decline" -> relationships.decline(player.getUUID(), characterId, lang);
            case "propose" -> relationships.propose(player.getUUID(), characterId, lang);
            default -> null;
        };
        if (decision != null) {
            notice = decision.message();
            sendCharacterReaction(player, characterId, notice);
        }
        sendRelationshipSnapshot(player, characterId, notice);
    }

    private void sendRelationshipSnapshot(ServerPlayer player, String characterId, String notice) {
        RelationshipManager.Snapshot state = relationships.snapshot(player.getUUID(), characterId);
        ServerPlayNetworking.send(player, new JennyRelationshipSnapshotPayload(characterId, state.level(), state.progress(),
                state.proposalPending(), state.canPropose(), state.history(), notice));
    }

    /** Presentes que cada personagem adora; valem mais que os genéricos. */
    private static final Map<String, Map<String, Integer>> FAVORITE_GIFTS = Map.of(
            "jenny", Map.of("golden_carrot", 30, "cake", 25, "poppy", 25),
            "mika", Map.of("lily_of_the_valley", 30, "oxeye_daisy", 25, "book", 25),
            "lucy", Map.of("allium", 30, "amethyst_shard", 25, "cookie", 20),
            "bia", Map.of("oxeye_daisy", 30, "sunflower", 25, "sweet_berries", 25),
            "slime", Map.of("lily_pad", 30, "slime_ball", 25, "cookie", 20),
            "galath", Map.of("blaze_powder", 30, "magma_cream", 25, "gold_ingot", 20));

    private static final List<String> TOP_GIFTS = List.of(
            "diamond", "emerald", "golden_apple", "enchanted_golden_apple", "cake");
    private static final List<String> LIKED_GIFTS = List.of(
            "gold_ingot", "amethyst_shard", "cookie", "bread", "sunflower", "lily_of_the_valley",
            "rose_bush", "peony", "lilac", "poppy", "dandelion", "blue_orchid", "allium",
            "azure_bluet", "red_tulip", "orange_tulip", "white_tulip", "pink_tulip", "oxeye_daisy",
            "cornflower");
    private static final List<String> THEMATIC_GIFTS = List.of(
            "golden_carrot", "book", "sweet_berries", "honey_bottle", "lily_pad", "slime_ball",
            "blaze_powder", "magma_cream", "nether_wart");

    static int giftPoints(ItemStack stack) {
        return giftPoints(stack, "jenny");
    }

    static int giftPoints(ItemStack stack, String characterId) {
        if (stack.isEmpty()) return 0;
        String item = BuiltInRegistries.ITEM.getKey(stack.getItem()).getPath();
        return giftPointsForItem(item, characterId);
    }

    /** Versão pura, testável sem inicializar os registros do Minecraft. */
    static int giftPointsForItem(String item, String characterId) {
        if (item == null || item.isBlank()) return 0;
        Map<String, Integer> favorites = FAVORITE_GIFTS.get(characterId == null ? "" : characterId);
        if (favorites != null) {
            Integer favorite = favorites.get(item);
            if (favorite != null) return favorite;
        }
        if (TOP_GIFTS.contains(item)) return 15;
        if (LIKED_GIFTS.contains(item)) return 10;
        if (THEMATIC_GIFTS.contains(item)) return 5;
        return 0;
    }

    static boolean isFavoriteGift(String item, String characterId) {
        Map<String, Integer> favorites = FAVORITE_GIFTS.get(characterId == null ? "" : characterId);
        return favorites != null && favorites.containsKey(item);
    }

    private void handleSettingsPayload(ServerPlayer player, JennySettingsPayload payload) {
        String notice = "";
        if ("get".equals(payload.setting())) {
            sendSettings(player, notice);
            return;
        }
        if (!player.hasPermissions(cfg.commandPermissionLevel)) {
            sendSettings(player, msg(player, "jennyai.msg.no_permission"));
            return;
        }
        int value = payload.value();
        boolean changed = true;
        switch (payload.setting()) {
            case "emotions" -> cfg.enableEmotions = value != 0;
            case "auto_gestures" -> cfg.enableAutoGestures = value != 0;
            case "sounds" -> cfg.enableSounds = value != 0;
            case "ai_animations" -> {
                cfg.enableAiAnimations = value != 0;
                notice = msg(player, cfg.enableAiAnimations
                        ? "jennyai.msg.ai_animations.on" : "jennyai.msg.ai_animations.off");
            }
            case "animations" -> cfg.enableAnimations = value != 0;
            case "voice" -> cfg.enableVoice = value != 0;
            case "ai_language" -> {
                int index = Math.max(0, Math.min(4, value));
                String next = index == 0 ? JennyLang.AUTO : JennyLang.fromIndex(index).configValue();
                if (!next.equalsIgnoreCase(cfg.aiLanguage)) {
                    cfg.aiLanguage = next;
                    resetNpcSessions();
                }
                notice = msg(player, "jennyai.msg.ai_language.set", msg(player, "jennyai.lang." + next));
            }
            case "gesture_frequency" -> cfg.gestureFrequencyPercent = clampPercent(value);
            case "sound_frequency" -> cfg.soundFrequencyPercent = clampPercent(value);
            case "reaction_intensity" -> cfg.reactionIntensity = clampPercent(value);
            case "scene_initiative" -> cfg.sceneProposalFrequencyPercent = clampPercent(value);
            default -> {
                changed = false;
                notice = msg(player, "jennyai.msg.unknown_setting");
            }
        }
        if (changed) {
            cfg.save(LOG);
            LOG.info("[jennyai] opção '{}' atualizada pelo jogador {}.", payload.setting(), player.getUUID());
        }
        sendSettings(player, notice);
    }

    private void sendSettings(ServerPlayer player, String notice) {
        LivingEntity jenny = findJenny(player);
        String phVersion = FabricLoader.getInstance().getModContainer("pleasurehorizons")
                .map(mod -> mod.getMetadata().getVersion().getFriendlyString())
                .orElse(msg(player, "jennyai.msg.ph_not_detected"));
        String adapter = msg(player, "jennyai.msg.adapter_tested", cfg.pleasureHorizonsTestedVersion,
                jenny == null ? msg(player, "jennyai.msg.jenny_not_in_radius")
                        : bridge.describe(jenny, languageFor(player)));
        int languageIndex = JennyLang.AUTO.equalsIgnoreCase(cfg.aiLanguage) ? 0
                : JennyLang.fromCode(cfg.aiLanguage).index();
        ServerPlayNetworking.send(player, new JennySettingsSnapshotPayload(cfg.enableEmotions,
                cfg.enableAutoGestures, cfg.enableSounds, cfg.enableAiAnimations, cfg.enableAnimations, cfg.enableVoice,
                cfg.gestureFrequencyPercent, cfg.soundFrequencyPercent, cfg.reactionIntensity,
                cfg.sceneProposalFrequencyPercent, languageIndex, player.hasPermissions(cfg.commandPermissionLevel),
                phVersion, adapter, notice));
    }

    JennyLang languageFor(ServerPlayer player) {
        String clientLocale = player == null ? null : clientLanguages.get(player.getUUID());
        return JennyLang.resolve(cfg.aiLanguage, clientLocale);
    }

    String msg(ServerPlayer player, String key, Object... args) {
        return JennyTranslations.tr(languageFor(player), key, args);
    }

    private String msg(CommandSourceStack source, String key, Object... args) {
        ServerPlayer player = source.getPlayer();
        return JennyTranslations.tr(player == null ? JennyLang.EN_US : languageFor(player), key, args);
    }

    private void resetNpcSessions() {
        entityToNpc.values().forEach(p2::kill);
        entityToNpc.clear();
        npcToEntity.clear();
        npcLanguages.clear();
    }

    private EmotionState emotionFor(String characterId) {
        return emotions.computeIfAbsent(characterId, id -> EmotionState.load(LOG, id));
    }

    JennyConfig config() { return cfg; }

    RelationshipManager relationships() { return relationships; }

    PleasureHorizonsBridge bridge() { return bridge; }

    private void probeNearbyBridge(ServerPlayer player) {
        if (player == null || player.isRemoved()) return;
        for (LivingEntity entity : player.serverLevel().getEntitiesOfClass(
                LivingEntity.class, player.getBoundingBox().inflate(64.0))) {
            if (JennyCharacterCatalog.fromEntity(entity).isPresent()) {
                bridge.probe(entity.getClass());
                return;
            }
        }
    }

    SceneConsentManager sceneConsents() { return sceneConsents; }

    /** Toca uma animação validada para o personagem; nunca chama a IA. */
    boolean playAnimation(LivingEntity npc, String characterId, String animation) {
        if (!cfg.enableAnimations || animation == null || animation.isBlank()) return false;
        if (allowedAnimationsFor(characterId).stream().noneMatch(a -> a.equalsIgnoreCase(animation))) return false;
        if (cfg.dryRun) {
            LOG.info("[jennyai] dryRun: tocaria '{}' em {}.", animation, characterName(characterId));
            return false;
        }
        return animations.playExplicit(npc, animation, AnimationManager.Priority.CONTEXTUAL)
                == PleasureHorizonsBridge.Result.OK;
    }

    /**
     * Toca um clipe próprio da 2.0.0 (first_meet/hug_player) fora das allowlists da IA.
     * A bridge continua recusando cenas do Pleasure Horizons.
     */
    boolean playScriptedAnimation(LivingEntity npc, String characterId, String animation) {
        if (!cfg.enableAnimations || animation == null || animation.isBlank()) return false;
        if (cfg.dryRun) {
            LOG.info("[jennyai] dryRun: tocaria '{}' em {}.", animation, characterName(characterId));
            return false;
        }
        return animations.playExplicit(npc, animation, AnimationManager.Priority.MANUAL)
                == PleasureHorizonsBridge.Result.OK;
    }

    private static int clampPercent(int value) {
        return Math.max(0, Math.min(100, value));
    }

    // ------------------------------------------------------------------
    // Etapa 1 das animações: comandos de teste (a IA ainda NÃO controla animações)
    // ------------------------------------------------------------------

    private void registerCommands() {
        CommandRegistrationCallback.EVENT.register((dispatcher, registryAccess, environment) ->
                dispatcher.register(Commands.literal("jennyai")
                        .requires(src -> src.hasPermission(cfg.commandPermissionLevel))
                        .then(Commands.literal("status").executes(ctx -> cmdStatus(ctx.getSource())))
                        .then(Commands.literal("presente").executes(ctx -> cmdGift(ctx.getSource())))
                        .then(Commands.literal("cena").executes(ctx -> cmdSceneRequest(ctx.getSource())))
                        .then(Commands.literal("casa")
                                .executes(ctx -> cmdHomeStatus(ctx.getSource()))
                                .then(Commands.literal("definir").executes(ctx -> cmdHomeSet(ctx.getSource())))
                                .then(Commands.literal("limpar").executes(ctx -> cmdHomeClear(ctx.getSource()))))
                        .then(Commands.literal("visita").executes(ctx -> cmdVisit(ctx.getSource())))
                        .then(Commands.literal("primeira").executes(ctx -> cmdFirstMeetReset(ctx.getSource())))
                        .then(Commands.literal("demo")
                                .then(Commands.literal("primeira").executes(ctx -> cmdDemo(ctx.getSource(), "primeira")))
                                .then(Commands.literal("abraco").executes(ctx -> cmdDemo(ctx.getSource(), "abraco"))))
                        .then(Commands.literal("relacionamento")
                                .then(Commands.literal("importar").executes(ctx -> cmdImportRelationship(ctx.getSource()))))
                        .then(Commands.literal("stop").executes(ctx -> cmdStop(ctx.getSource())))
                        .then(Commands.literal("morph")
                                .then(Commands.literal("list").executes(ctx -> cmdMorphList(ctx.getSource())))
                                .then(Commands.literal("off").executes(ctx -> cmdMorphOff(ctx.getSource())))
                                .then(Commands.argument("id", StringArgumentType.word())
                                        .suggests((ctx, builder) -> SharedSuggestionProvider.suggest(
                                                morph.availableIds(ctx.getSource().getLevel()), builder))
                                        .executes(ctx -> cmdMorph(ctx.getSource(),
                                                StringArgumentType.getString(ctx, "id")))))
                        .then(Commands.literal("anim")
                                .then(Commands.argument("nome", StringArgumentType.word())
                                        .suggests((ctx, builder) ->
                                                SharedSuggestionProvider.suggest(cfg.allowedAnimations, builder))
                                        .executes(ctx -> cmdAnim(ctx.getSource(),
                                                StringArgumentType.getString(ctx, "nome")))))));
    }

    private LivingEntity findJenny(ServerPlayer p) {
        return findCharacter(p, "jenny");
    }

    private LivingEntity findCharacter(ServerPlayer p, String characterId) {
        AABB box = p.getBoundingBox().inflate(cfg.hearingRadius);
        return p.serverLevel().getEntitiesOfClass(LivingEntity.class, box,
                        entity -> matchesCharacter(entity, characterId)).stream()
                .min(Comparator.comparingDouble(e -> e.distanceToSqr(p))).orElse(null);
    }

    private boolean matchesCharacter(LivingEntity entity, String characterId) {
        if ("jenny".equals(characterId)
                && GIRL_TYPE.equals(BuiltInRegistries.ENTITY_TYPE.getKey(entity.getType()).toString())
                && cfg.girlId.equals(nbtOf(entity).getString("MasterGirlID"))) return true;
        return JennyCharacterCatalog.fromEntity(entity)
                .map(definition -> definition.id().equals(characterId)).orElse(false);
    }

    private static int ok(CommandSourceStack src, String msg) {
        src.sendSuccess(() -> Component.literal("[JennyAI] " + msg), false);
        return 1;
    }

    private static int fail(CommandSourceStack src, String msg) {
        src.sendFailure(Component.literal("[JennyAI] " + msg));
        return 0;
    }

    private int cmdStatus(CommandSourceStack src) throws CommandSyntaxException {
        ServerPlayer p = src.getPlayerOrException();
        LivingEntity jenny = findJenny(p);
        if (jenny == null) return fail(src, msg(src, "jennyai.msg.jenny_not_found", cfg.hearingRadius));
        String phVersion = FabricLoader.getInstance().getModContainer("pleasurehorizons")
                .map(mod -> mod.getMetadata().getVersion().getFriendlyString())
                .orElse(msg(src, "jennyai.msg.ph_not_detected"));
        ok(src, msg(src, "jennyai.msg.status.ph", phVersion, cfg.pleasureHorizonsTestedVersion,
                bridge.describe(jenny, languageFor(p))));
        return ok(src, msg(src, "jennyai.msg.status.animations",
                msg(src, cfg.enableAnimations ? "jennyai.msg.enabled" : "jennyai.msg.disabled"),
                cfg.dryRun ? " (dryRun)" : "",
                cfg.enableEmotions ? msg(src, "jennyai.mood."
                        + emotionFor("jenny").mood().name().toLowerCase(Locale.ROOT))
                        : msg(src, "jennyai.msg.disabled"),
                msg(src, cfg.enableAutoGestures ? "jennyai.msg.active" : "jennyai.msg.inactive"),
                msg(src, cfg.enableSounds ? "jennyai.msg.active" : "jennyai.msg.inactive"),
                cfg.allowedAnimations));
    }

    private int cmdAnim(CommandSourceStack src, String name) throws CommandSyntaxException {
        ServerPlayer p = src.getPlayerOrException();
        String anim = name.toLowerCase(Locale.ROOT);
        if (!cfg.enableAnimations) return fail(src, msg(src, "jennyai.msg.anim.disabled"));
        if (cfg.allowedAnimations.stream().noneMatch(a -> a.equalsIgnoreCase(anim))) {
            return fail(src, msg(src, "jennyai.msg.anim.not_allowed", anim));
        }
        LivingEntity jenny = findJenny(p);
        if (jenny == null) return fail(src, msg(src, "jennyai.msg.jenny_not_found", cfg.hearingRadius));
        if (cfg.dryRun) {
            LOG.info("[jennyai] dryRun: tocaria '{}' em {}", anim, jenny.getUUID());
            return ok(src, msg(src, "jennyai.msg.anim.dryrun", anim));
        }
        return report(src, animations.playExplicit(jenny, anim, AnimationManager.Priority.MANUAL),
                msg(src, "jennyai.msg.anim.sent", anim));
    }

    private int cmdStop(CommandSourceStack src) throws CommandSyntaxException {
        ServerPlayer p = src.getPlayerOrException();
        LivingEntity jenny = findJenny(p);
        if (jenny == null) return fail(src, msg(src, "jennyai.msg.jenny_not_found", cfg.hearingRadius));
        if (cfg.dryRun) return ok(src, msg(src, "jennyai.msg.anim.dryrun_clear"));
        return report(src, animations.stopExplicit(jenny, AnimationManager.Priority.MANUAL),
                msg(src, "jennyai.msg.anim.cleared"));
    }

    private int cmdMorph(CommandSourceStack src, String id) throws CommandSyntaxException {
        ServerPlayer player = src.getPlayerOrException();
        if (!morph.isAvailable())
            return fail(src, msg(src, "jennyai.msg.morph.unavailable"));
        return switch (morph.morph(player, id)) {
            case OK -> {
                String applied = morph.currentId(player);
                if (applied == null || applied.isBlank()) applied = id;
                yield ok(src, msg(src, "jennyai.msg.morph.applied", applied));
            }
            case UNKNOWN_ID -> fail(src, msg(src, "jennyai.msg.morph.unknown", id));
            case NOT_MORPHED -> fail(src, msg(src, "jennyai.msg.morph.not_morphed"));
            case UNAVAILABLE -> fail(src, msg(src, "jennyai.msg.morph.unavailable"));
            case FAILED -> fail(src, msg(src, "jennyai.msg.morph.refused"));
        };
    }

    private int cmdMorphList(CommandSourceStack src) throws CommandSyntaxException {
        ServerPlayer player = src.getPlayerOrException();
        List<String> ids = morph.availableIds(player.serverLevel());
        if (!morph.isAvailable() && ids.isEmpty())
            return fail(src, msg(src, "jennyai.msg.morph.unavailable"));
        if (ids.isEmpty())
            return fail(src, msg(src, "jennyai.msg.morph.none"));
        return ok(src, msg(src, "jennyai.msg.morph.list", ids.size(), String.join(", ", ids)));
    }

    private int cmdMorphOff(CommandSourceStack src) throws CommandSyntaxException {
        ServerPlayer player = src.getPlayerOrException();
        if (!morph.isAvailable())
            return fail(src, msg(src, "jennyai.msg.morph.unavailable"));
        return switch (morph.unmorph(player)) {
            case OK -> ok(src, msg(src, "jennyai.msg.morph.removed"));
            case NOT_MORPHED -> fail(src, msg(src, "jennyai.msg.morph.not_morphed"));
            case UNKNOWN_ID -> fail(src, msg(src, "jennyai.msg.morph.unknown_short"));
            case UNAVAILABLE -> fail(src, msg(src, "jennyai.msg.morph.unavailable"));
            case FAILED -> fail(src, msg(src, "jennyai.msg.morph.remove_failed"));
        };
    }

    private int cmdGift(CommandSourceStack src) throws CommandSyntaxException {
        ServerPlayer player = src.getPlayerOrException();
        LivingEntity recipient = findNearestCharacter(player, cfg.hearingRadius);
        if (recipient == null) return fail(src, msg(src, "jennyai.msg.npc_none_radius", cfg.hearingRadius));
        String characterId = characterIdOf(recipient);
        int points = giveGiftTo(player, recipient, characterId);
        return points > 0 ? 1 : 0;
    }

    private int cmdHomeStatus(CommandSourceStack src) throws CommandSyntaxException {
        if (autonomy == null) return fail(src, msg(src, "jennyai.msg.autonomy_not_ready"));
        ServerPlayer player = src.getPlayerOrException();
        LivingEntity npc = findNearestCharacter(player, cfg.hearingRadius);
        if (npc == null) return fail(src, msg(src, "jennyai.msg.npc_none_radius", cfg.hearingRadius));
        String characterId = characterIdOf(npc);
        return ok(src, autonomy.homeStatus(player, npc, characterId));
    }

    private int cmdHomeSet(CommandSourceStack src) throws CommandSyntaxException {
        if (autonomy == null) return fail(src, msg(src, "jennyai.msg.autonomy_not_ready"));
        ServerPlayer player = src.getPlayerOrException();
        LivingEntity npc = findNearestCharacter(player, cfg.hearingRadius);
        if (npc == null) return fail(src, msg(src, "jennyai.msg.npc_none_radius", cfg.hearingRadius));
        String characterId = characterIdOf(npc);
        autonomy.setHome(player, npc, characterId, player.getX(), player.getY(), player.getZ());
        return ok(src, msg(src, "jennyai.msg.home_set", characterName(characterId)));
    }

    private int cmdHomeClear(CommandSourceStack src) throws CommandSyntaxException {
        if (autonomy == null) return fail(src, msg(src, "jennyai.msg.autonomy_not_ready"));
        ServerPlayer player = src.getPlayerOrException();
        LivingEntity npc = findNearestCharacter(player, cfg.hearingRadius);
        if (npc == null) return fail(src, msg(src, "jennyai.msg.npc_none_radius", cfg.hearingRadius));
        String characterId = characterIdOf(npc);
        autonomy.clearHome(player, npc, characterId);
        return ok(src, msg(src, "jennyai.msg.home_cleared", characterName(characterId)));
    }

    private int cmdVisit(CommandSourceStack src) throws CommandSyntaxException {
        if (autonomy == null) return fail(src, msg(src, "jennyai.msg.autonomy_not_ready"));
        ServerPlayer player = src.getPlayerOrException();
        LivingEntity npc = findNearestCharacter(player, cfg.hearingRadius);
        if (npc == null) return fail(src, msg(src, "jennyai.msg.npc_none_radius", cfg.hearingRadius));
        String characterId = characterIdOf(npc);
        return autonomy.forceVisit(player, npc, characterId)
                ? ok(src, msg(src, "jennyai.msg.visit_started", characterName(characterId)))
                : 0;
    }

    private int cmdFirstMeetReset(CommandSourceStack src) throws CommandSyntaxException {
        if (autonomy == null) return fail(src, msg(src, "jennyai.msg.autonomy_not_ready"));
        ServerPlayer player = src.getPlayerOrException();
        LivingEntity npc = findNearestCharacter(player, cfg.hearingRadius);
        if (npc == null) return fail(src, msg(src, "jennyai.msg.npc_none_radius", cfg.hearingRadius));
        String characterId = characterIdOf(npc);
        autonomy.resetFirstMeet(player, npc, characterId);
        return ok(src, msg(src, "jennyai.msg.first_meet_reset", characterName(characterId)));
    }

    private int cmdDemo(CommandSourceStack src, String kind) throws CommandSyntaxException {
        if (autonomy == null) return fail(src, msg(src, "jennyai.msg.autonomy_not_ready"));
        ServerPlayer player = src.getPlayerOrException();
        LivingEntity npc = findNearestCharacter(player, cfg.hearingRadius);
        if (npc == null) return fail(src, msg(src, "jennyai.msg.npc_none_radius", cfg.hearingRadius));
        String characterId = characterIdOf(npc);
        boolean played = switch (kind) {
            case "primeira" -> autonomy.demoFirstMeet(player, npc, characterId);
            case "abraco" -> autonomy.demoHug(player, npc, characterId);
            default -> false;
        };
        if (!played) return fail(src, msg(src, "jennyai.msg.demo_failed"));
        return ok(src, msg(src, "jennyai.msg.demo_played", kind, characterName(characterId)));
    }

    /** Presente validado e aplicado a uma NPC específica; usado pelo comando e pelo menu radial. */
    int giveGiftTo(ServerPlayer player, LivingEntity recipient, String characterId) {
        ItemStack stack = player.getMainHandItem();
        String item = BuiltInRegistries.ITEM.getKey(stack.getItem()).getPath();
        int points = giftPoints(stack, characterId);
        if (points <= 0) {
            sendCharacterReactionKey(player, characterId, "jennyai.msg.gift.help");
            return 0;
        }

        RelationshipManager.Change change = relationships.recordGift(player.getUUID(), characterId,
                stack.getHoverName().getString(), points, languageFor(player));
        if (change.points() <= 0) {
            sendCharacterReaction(player, characterId, change.event());
            return 0;
        }
        boolean favorite = isFavoriteGift(item, characterId);
        if (!player.getAbilities().instabuild) stack.shrink(1);
        player.getInventory().setChanged();
        String reaction = favorite ? favoriteGiftLine(player, characterId)
                : msg(player, "jennyai.line.gift.generic");
        sendCharacterReaction(player, characterId,
                msg(player, "jennyai.msg.gift.received", reaction, change.points()));
        if (cfg.enableAnimations) {
            boolean played = favorite && playAnimation(recipient, characterId, "fhappy");
            if (!played) playAnimation(recipient, characterId, "wave");
        }
        if (change.proposalCreated()) sendProposal(player, characterId);
        return change.points();
    }

    private String favoriteGiftLine(ServerPlayer player, String characterId) {
        String suffix = switch (characterId) {
            case "jenny", "mika", "lucy", "bia", "slime", "galath" -> characterId;
            default -> "generic";
        };
        return msg(player, "jennyai.line.gift." + suffix);
    }

    private int cmdSceneRequest(CommandSourceStack src) throws CommandSyntaxException {
        ServerPlayer player = src.getPlayerOrException();
        LivingEntity jenny = findJenny(player);
        if (jenny == null) return fail(src, msg(src, "jennyai.msg.scene.jenny_not_near"));
        if (!cfg.enablePleasureHorizonsScenes) return fail(src, msg(src, "jennyai.msg.scene.disabled"));
        RelationshipManager.Snapshot relationship = relationships.snapshot(player.getUUID());
        if (relationship.level() < RelationshipManager.Level.GIRLFRIEND.ordinal())
            return fail(src, msg(src, "jennyai.msg.scene.level"));
        if (relationship.proposalPending()) return fail(src, msg(src, "jennyai.msg.scene.proposal_pending"));
        if (Boolean.TRUE.equals(bridge.inScene(jenny))) return fail(src, msg(src, "jennyai.msg.scene.in_scene"));
        SceneConsentManager.Result result = sceneConsents.request(player.getUUID(), jenny.getUUID(), System.currentTimeMillis());
        if (result != SceneConsentManager.Result.CREATED)
            return fail(src, msg(src, "jennyai.msg.scene.invite_pending"));

        String ask = "[Pedido explícito do jogador para uma cena de casal do Pleasure Horizons. "
                + "Decida livremente se Jenny consente. Use accept_couple_scene_request ou "
                + "decline_couple_scene_request e sempre inclua sua fala completa em spoken_text.]";
        String state = buildState(jenny, "jenny", player, player.serverLevel(), false, ask);
        long queuedAt = System.currentTimeMillis();
        io.execute(() -> talk(jenny.getUUID(), "jenny", player.getName().getString(), ask, state, player, queuedAt));
        return ok(src, msg(src, "jennyai.msg.scene.sent"));
    }

    private int cmdImportRelationship(CommandSourceStack src) throws CommandSyntaxException {
        ServerPlayer player = src.getPlayerOrException();
        return switch (relationships.importLegacyProfile(player.getUUID())) {
            case IMPORTED -> ok(src, msg(src, "jennyai.msg.rel.imported"));
            case NOT_FOUND -> fail(src, msg(src, "jennyai.msg.rel.not_found"));
            case ALREADY_HAS_DATA -> fail(src, msg(src, "jennyai.msg.rel.already"));
        };
    }

    private int report(CommandSourceStack src, PleasureHorizonsBridge.Result r, String okMsg) {
        return switch (r) {
            case OK -> ok(src, okMsg);
            case IN_SCENE -> fail(src, msg(src, "jennyai.msg.report.in_scene"));
            case UNAVAILABLE -> fail(src, msg(src, "jennyai.msg.report.unavailable"));
            case SCENE_REQUESTED -> ok(src, msg(src, "jennyai.msg.report.scene_requested"));
            case NO_COUPLE_SCENE -> fail(src, msg(src, "jennyai.msg.report.no_scene"));
            case FAILED -> fail(src, msg(src, "jennyai.msg.report.failed"));
        };
    }

    private CompoundTag nbtOf(Entity e) {
        CompoundTag nbt = new CompoundTag();
        e.saveWithoutId(nbt);
        return nbt;
    }

    String characterIdOf(LivingEntity entity) {
        if (GIRL_TYPE.equals(BuiltInRegistries.ENTITY_TYPE.getKey(entity.getType()).toString())
                && cfg.girlId.equals(nbtOf(entity).getString("MasterGirlID"))) return "jenny";
        return JennyCharacterCatalog.fromEntity(entity).map(JennyCharacterCatalog.Definition::id).orElse("jenny");
    }

    String characterName(String characterId) {
        if ("jenny".equals(characterId)) return cfg.displayName;
        return JennyCharacterCatalog.byId(characterId)
                .map(JennyCharacterCatalog.Definition::displayName).orElse(characterId);
    }

    void sendCharacterReaction(ServerPlayer player, String characterId, String text) {
        player.sendSystemMessage(Component.literal("<" + characterName(characterId) + "> ")
                .withStyle(ChatFormatting.LIGHT_PURPLE)
                .append(Component.literal(text).withStyle(ChatFormatting.WHITE)));
    }

    void sendCharacterReactionKey(ServerPlayer player, String characterId, String key, Object... args) {
        sendCharacterReaction(player, characterId, msg(player, key, args));
    }

    private void onChat(ServerPlayer sender, String text) {
        if (text == null || text.isBlank()) return;
        ServerLevel world = sender.serverLevel();
        AABB box = sender.getBoundingBox().inflate(cfg.hearingRadius);
        List<LivingEntity> near = world.getEntitiesOfClass(LivingEntity.class, box,
                entity -> JennyCharacterCatalog.fromEntity(entity).isPresent());
        long now = System.currentTimeMillis();

        // Uma resposta "sim/não" deve voltar à NPC que fez/recebeu o convite, mesmo se outra estiver mais perto.
        UUID pendingSceneEntity = sceneConsents.jennyForPlayer(sender.getUUID(), now);
        LivingEntity jenny = null;
        if (pendingSceneEntity != null) {
            Entity pendingEntity = world.getEntity(pendingSceneEntity);
            if (pendingEntity instanceof LivingEntity living && near.contains(living)) {
                jenny = living;
            } else {
                sceneConsents.decline(sender.getUUID(), now);
                sender.sendSystemMessage(Component.literal("[JennyAI] "
                        + msg(sender, "jennyai.msg.scene.cancelled")));
                return;
            }
        }
        if (jenny == null) {
            if (near.isEmpty()) return;
            jenny = near.stream().min(Comparator.comparingDouble(e -> e.distanceToSqr(sender))).orElse(null);
        }
        if (jenny == null) return;
        String characterId = characterIdOf(jenny);
        if (autonomy != null) {
            autonomy.markMet(sender, characterId);
            if (autonomy.handleLocalCommand(sender, jenny, characterId, text)) {
                lastChat.put(sender.getUUID(), now);
                return;
            }
        }
        if (handleSceneAnswer(sender, jenny, characterId, text, now)) {
            lastChat.put(sender.getUUID(), now);
            return;
        }
        boolean scenePending = sceneConsents.hasJennyProposal(sender.getUUID(), now)
                || sceneConsents.hasPlayerRequest(sender.getUUID(), now);
        RelationshipManager.Decision answer = scenePending
                ? new RelationshipManager.Decision(false, relationships.snapshot(sender.getUUID(), characterId).level(), "")
                : relationships.answerProposal(sender.getUUID(), characterId, text, languageFor(sender));
        if (answer.applied()) {
            lastChat.put(sender.getUUID(), now);
            sendCharacterReaction(sender, characterId, answer.message());
            return;
        }
        Long last = lastChat.get(sender.getUUID());
        if (last != null && now - last < cfg.cooldownMs) return;
        lastChat.put(sender.getUUID(), now);
        if (!scenePending) {
            RelationshipManager.Change change = relationships.recordInteraction(sender.getUUID(), characterId, text,
                    languageFor(sender));
            if (change.points() < 0)
                sendCharacterReactionKey(sender, characterId, "jennyai.line.hurt");
            if (change.proposalCreated()) sendProposal(sender, characterId);
        }

        String message = text.length() > cfg.maxMessageChars ? text.substring(0, cfg.maxMessageChars) : text;
        Long lastDamage = lastPlayerDamage.get(sender.getUUID());
        boolean playerInjured = lastDamage != null && System.currentTimeMillis() - lastDamage < 20_000;
        String state = buildState(jenny, characterId, sender, world, playerInjured, text);
        UUID jennyId = jenny.getUUID();
        String senderName = sender.getName().getString();

        long queuedAt = System.currentTimeMillis();
        io.execute(() -> talk(jennyId, characterId, senderName, message, state, sender, queuedAt));
    }

    private boolean handleSceneAnswer(ServerPlayer player, LivingEntity jenny, String characterId, String text, long now) {
        String answer = text.toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N} ]", " ")
                .trim().replaceAll("\\s+", " ");
        boolean yes = java.util.Set.of("sim", "aceito", "claro", "quero", "eu aceito", "sim aceito").contains(answer);
        boolean no = java.util.Set.of("não", "nao", "recuso", "agora não", "agora nao", "não aceito", "nao aceito")
                .contains(answer);
        if (sceneConsents.hasJennyProposal(player.getUUID(), now)) {
            UUID expectedJenny = sceneConsents.jennyForPlayer(player.getUUID(), now);
            if (expectedJenny == null || !expectedJenny.equals(jenny.getUUID())) return false;
            if (yes && sceneConsents.consentFromPlayer(player.getUUID(), now) == SceneConsentManager.Result.CREATED)
                startConsensualScene(player, jenny, characterId);
            else if (no) {
                sceneConsents.decline(player.getUUID(), now);
                sendCharacterReactionKey(player, characterId, "jennyai.line.scene_declined");
            } else return false;
            return true;
        }
        if (sceneConsents.hasPlayerRequest(player.getUUID(), now) && no) {
            UUID expectedJenny = sceneConsents.jennyForPlayer(player.getUUID(), now);
            if (expectedJenny == null || !expectedJenny.equals(jenny.getUUID())) return false;
            sceneConsents.decline(player.getUUID(), now);
            sendCharacterReactionKey(player, characterId, "jennyai.line.scene_cancelled");
            return true;
        }
        return false;
    }

    void startConsensualScene(ServerPlayer player, LivingEntity jenny, String characterId) {
        long now = System.currentTimeMillis();
        UUID expected = sceneConsents.jennyForPlayer(player.getUUID(), now);
        if (expected == null || !expected.equals(jenny.getUUID())) return;
        if (player.serverLevel() != jenny.level() || !player.isAlive()
                || player.distanceToSqr(jenny) > (double) cfg.hearingRadius * cfg.hearingRadius) {
            sceneConsents.decline(player.getUUID(), now);
            sendCharacterReactionKey(player, characterId, "jennyai.line.scene_expired");
            return;
        }
        if (!cfg.enablePleasureHorizonsScenes || relationships.snapshot(player.getUUID(), characterId).level()
                < RelationshipManager.Level.GIRLFRIEND.ordinal()) {
            sceneConsents.decline(player.getUUID(), now);
            sendCharacterReactionKey(player, characterId, "jennyai.line.scene_cant_start");
            return;
        }
        UUID approvedJenny = sceneConsents.consumeReady(player.getUUID(), now);
        if (approvedJenny == null || !approvedJenny.equals(jenny.getUUID())) return;
        if (cfg.dryRun) {
            LOG.info("[jennyai] dryRun: consentimento mútuo; iniciaria uma cena do PH com {}.", player.getUUID());
            sendCharacterReactionKey(player, characterId, "jennyai.line.scene_dryrun");
            return;
        }
        PleasureHorizonsBridge.Result result = bridge.startCoupleScene(jenny, player, characterId);
        switch (result) {
            case SCENE_REQUESTED -> { }
            case NO_COUPLE_SCENE -> sendCharacterReactionKey(player, characterId, "jennyai.line.scene_no_profile");
            case IN_SCENE -> sendCharacterReactionKey(player, characterId, "jennyai.line.scene_already");
            case UNAVAILABLE -> sendCharacterReactionKey(player, characterId, "jennyai.line.scene_unavailable");
            default -> sendCharacterReactionKey(player, characterId, "jennyai.line.scene_failed");
        }
    }

    /** Contexto curto e neutro enviado junto de cada fala (gasta poucos tokens). */
    private String buildState(LivingEntity jenny, String characterId, ServerPlayer player, ServerLevel world, boolean playerInjured,
                             String incomingMessage) {
        CompoundTag nbt = nbtOf(jenny);
        boolean day = (world.getDayTime() % 24000L) < 12000L;
        String pose = nbt.getBoolean("IsSleeping") ? "dormindo" : nbt.getBoolean("Sitting") ? "sentada" : "em pé";
        double distance = Math.sqrt(jenny.distanceToSqr(player));
        EmotionState characterEmotion = emotionFor(characterId);
        if (cfg.enableEmotions) {
            characterEmotion.environment(day, world.isRaining(), playerInjured, distance, cfg.emotionDecayMinutes,
                    cfg.reactionIntensity);
            characterEmotion.conversation(incomingMessage == null ? "" : incomingMessage.toLowerCase(Locale.ROOT),
                    cfg.reactionIntensity);
            characterEmotion.save();
        }
        String name = characterName(characterId);
        String state = String.format("É %s%s. %s está %s, com %.0f de vida. O jogador está a %.0f blocos, com %.0f de vida. "
                        + "Nível de relacionamento: %s.", day ? "dia" : "noite",
                world.isRaining() ? " e está chovendo" : "", name, pose, jenny.getHealth(), distance, player.getHealth(),
                RelationshipManager.levelName(relationships.snapshot(player.getUUID(), characterId).level(),
                        languageFor(player)));
        NpcNeeds needs = npcStates == null ? null : npcStates.get(player.getUUID(), characterId);
        if (needs != null)
            state += String.format(Locale.ROOT, " Desejo %.0f/100, energia %.0f/100, social %.0f/100.",
                    needs.desire, needs.energy, needs.social);
        if (cfg.enableEmotions) state += " " + characterEmotion.prompt() + ".";
        if (cfg.enablePleasureHorizonsScenes)
            state += " Iniciativa para convidar o jogador a um momento a sós: "
                    + cfg.sceneProposalFrequencyPercent + "% (0% significa não propor por iniciativa própria; "
                    + "100% significa propor quando o contexto e o relacionamento forem adequados). "
                    + "Isso não altera a resposta a pedidos do jogador nem o consentimento explícito.";
        return state;
    }

    private void sendProposal(ServerPlayer player) { sendProposal(player, "jenny"); }

    private void sendProposal(ServerPlayer player, String characterId) {
        int nextLevel = Math.min(3, relationships.snapshot(player.getUUID(), characterId).level() + 1);
        sendCharacterReactionKey(player, characterId, "jennyai.line.proposal." + nextLevel);
    }

    private void sendJennyReaction(ServerPlayer player, String text) {
        player.sendSystemMessage(Component.literal("<" + cfg.displayName + "> ")
                .withStyle(ChatFormatting.LIGHT_PURPLE)
                .append(Component.literal(text).withStyle(ChatFormatting.WHITE)));
    }

    private void talk(UUID jennyId, String characterId, String senderName, String message, String state,
                      ServerPlayer sender, long queuedAt) {
        Object lock = npcChatLocks.computeIfAbsent(jennyId, ignored -> new Object());
        synchronized (lock) {
            if (cfg.debug) LOG.info("[jennyai] NPC {} aguardou {} ms na fila de chat.",
                    characterName(characterId), System.currentTimeMillis() - queuedAt);
            talkLocked(jennyId, characterId, senderName, message, state, sender);
        }
    }

    private void talkLocked(UUID jennyId, String characterId, String senderName, String message, String state,
                            ServerPlayer sender) {
        try {
            p2.ensureStream(this::handleResponse);
            for (int attempt = 0; attempt < 2; attempt++) {
                String npcId = entityToNpc.get(jennyId);
                if (npcId == null) {
                    String name = characterName(characterId);
                    String description = "jenny".equals(characterId) ? cfg.characterDescription
                            : "A personagem " + name + " do Pleasure Horizons. Mantenha a identidade própria de "
                            + name + " e não fale como Jenny.";
                    JennyLang lang = languageFor(sender);
                    npcId = p2.spawn(name, name, description, spawnPrompt(characterId, lang),
                            effectiveVoiceId(), spawnCommands(characterId));
                    entityToNpc.put(jennyId, npcId);
                    npcToEntity.put(npcId, jennyId);
                    npcLanguages.put(npcId, lang);
                    LOG.info("[jennyai] NPC criado no Player2: {}", npcId);
                }
                // Não aguarda o TTS junto da resposta textual: a voz é solicitada em voiceIo após o texto chegar.
                pendingChatStartedAt.compute(npcId, (id, queue) -> {
                    ConcurrentLinkedQueue<Long> pending = queue == null ? new ConcurrentLinkedQueue<>() : queue;
                    pending.add(System.currentTimeMillis());
                    return pending;
                });
                Player2Client.ChatResult result = p2.chat(npcId, senderName, message, state, cfg.enableVoice);
                int status = result.status();
                if (status != 200) {
                    pendingChatStartedAt.computeIfPresent(npcId, (id, pending) -> {
                        pending.poll();
                        return pending.isEmpty() ? null : pending;
                    });
                }
                if (status == 200) return;
                if (status == 404) { // o app foi reiniciado e esqueceu o NPC: recria
                    entityToNpc.remove(jennyId);
                    npcToEntity.remove(npcId);
                    continue;
                }
                notice(sender, player2ErrorMessage(sender, status, result.errorMessage()));
                return;
            }
        } catch (Exception e) {
            LOG.warn("[jennyai] falha ao falar com o Player2: {}", e.toString());
            notice(sender, msg(sender, "jennyai.msg.player2.unreachable", backendLabel()));
        }
    }

    /** Nome do app que o addon está tentando alcançar, usado na mensagem de erro. */
    private String backendLabel() {
        String url = cfg.baseUrl == null ? "" : cfg.baseUrl.toLowerCase(Locale.ROOT);
        return url.contains("player2") || url.contains(":4315") ? "Player2" : "Orbe Studio";
    }

    private String player2ErrorMessage(ServerPlayer player, int status, String detail) {
        String normalized = detail == null ? "" : detail.toLowerCase(Locale.ROOT);
        if (status == 402 || normalized.contains("joule") || normalized.contains("insufficient credit")
                || normalized.contains("not enough credit"))
            return msg(player, "jennyai.msg.player2.credits");
        if (status == 429)
            return msg(player, "jennyai.msg.player2.rate");
        if (status == 401 || status == 403)
            return msg(player, "jennyai.msg.player2.auth");
        if (detail != null && !detail.isBlank())
            return msg(player, "jennyai.msg.player2.detail", detail);
        return msg(player, "jennyai.msg.player2.http", status);
    }

    /** Avisos de erro: no máximo um a cada 30 segundos. */
    private void notice(ServerPlayer player, String msg) {
        long now = System.currentTimeMillis();
        if (now - lastNotice < 30_000) return;
        lastNotice = now;
        MinecraftServer s = server;
        if (s != null) s.execute(() ->
                player.sendSystemMessage(Component.literal("[JennyAI] " + msg).withStyle(ChatFormatting.GRAY)));
    }

    // ------------------------------------------------------------------
    // Etapa 2: a IA pede animações pelo Player2 (funções play_animation / stop_animation)
    // ------------------------------------------------------------------

    private List<String> allowedAnimationsFor(String characterId) {
        return switch (characterId) {
            case "jenny" -> cfg.allowedAnimations == null ? List.of() : List.copyOf(cfg.allowedAnimations);
            // Listas conferidas nos assets efetivamente associados a cada modelo no Pleasure Horizons 0.8.2.
            case "mika" -> List.of("hug", "hugselected", "hugidle", "sit", "sleep", "crouch_idle");
            case "lucy" -> List.of("wave", "wave_idle", "fortnite", "sit", "crouch_idle");
            // A entidade pleasurehorizons:slime usa slime.animation.json; bbslime é outro modelo.
            case "slime" -> List.of("sit", "sleep", "crouch_idle");
            // Bia usa bia.animation.json; Galath usa o asset próprio do resource pack Galath.
            case "bia" -> List.of("wave", "wave_idle", "sit", "fhappy", "crouch_idle");
            case "galath" -> List.of("sit", "crouchidle");
            default -> List.of();
        };
    }

    private boolean aiAnimationsOn(String characterId) {
        return cfg.enableAnimations && cfg.enableAiAnimations && !allowedAnimationsFor(characterId).isEmpty();
    }

    private boolean aiAnimationsOn() { return aiAnimationsOn("jenny"); }

    /** Prompt do sistema; ganha uma dica curta só quando as funções de animação estão ativas. */
    private String spawnPrompt(String characterId, JennyLang lang) {
        boolean isJennyCharacter = "jenny".equals(characterId);
        boolean animationsAvailable = aiAnimationsOn(characterId);
        String prompt;
        if (isJennyCharacter) prompt = cfg.systemPrompt == null ? "" : cfg.systemPrompt;
        else {
            String name = characterName(characterId);
            prompt = "Você é " + name + ", uma personagem do Pleasure Horizons. Fale no idioma indicado pelo sistema, "
                    + "em primeira pessoa e com respostas curtas. Preserve sua identidade própria, não imite Jenny, "
                    + "e sempre responda com uma fala. Personalidade: ";
            String personality = cfg.characterPersonalities.get(characterId);
            prompt += personality == null || personality.isBlank()
                    ? "siga a personalidade da personagem no Pleasure Horizons, sem inventar fatos sobre ela."
                    : personality.trim();
        }
        if ("mika".equals(characterId) && animationsAvailable)
            prompt += " Em interações afetuosas, prefira hug ou hugidle; use hugselected apenas quando um abraço fizer sentido. "
                    + "Não escolha sit repetidamente: reserve sit, sleep e crouch_idle para situações em que essas posturas combinem com a conversa.";
        if ("lucy".equals(characterId) && animationsAvailable)
            prompt += " Use wave ou wave_idle para cumprimentar e se despedir; reserve fortnite para momentos realmente descontraídos e evite repetir sit.";
        if ("slime".equals(characterId) && animationsAvailable)
            prompt += " Use sit, sleep ou crouch_idle apenas quando a situação combinar; varie as respostas sem forçar uma animação em toda fala.";
        if (("bia".equals(characterId) || "galath".equals(characterId)) && animationsAvailable)
            prompt += " Use wave para cumprimentar, fhappy em momentos felizes e fortnite apenas em situações descontraídas; não repita gestos sem motivo.";
        if (animationsAvailable && (cfg.animationHint == null || cfg.animationHint.isBlank()
                || !cfg.animationHint.contains("spoken_text")))
            prompt += " Sempre produza uma fala em texto. Se chamar uma função de animação, inclua a frase falada "
                    + "completa no campo spoken_text; nunca responda somente com uma chamada de função. A animação "
                    + "acompanha a fala, não a substitui. Use no máximo uma animação curta por resposta.";
        if (animationsAvailable && cfg.animationHint != null && !cfg.animationHint.isBlank())
            prompt += " " + cfg.animationHint;
        if (cfg.enablePleasureHorizonsScenes)
            prompt += " Cenas do Pleasure Horizons só podem ser propostas no nível namorada ou esposa. "
                    + "Um convite nunca inicia a cena: espere consentimento explícito dos dois. "
                    + "Ao receber um pedido do jogador, escolha aceitar ou recusar pela função correspondente; "
                    + "ao propor, use a função de convite e aguarde a resposta sim do jogador.";
        return prompt + " " + lang.instruction();
    }

    private JsonArray spawnCommands(String characterId) {
        List<String> allowed = aiAnimationsOn(characterId) ? allowedAnimationsFor(characterId) : List.of();
        return NpcCommands.spec(allowed, cfg.animationDescriptions, cfg.enablePleasureHorizonsScenes);
    }

    /** Chamado pela thread do stream: entrega o texto e, se houver, executa os comandos no servidor. */
    private void handleResponse(Player2Client.NpcResponse r) {
        AtomicReference<Long> startedAtRef = new AtomicReference<>();
        pendingChatStartedAt.computeIfPresent(r.npcId(), (id, pending) -> {
            startedAtRef.set(pending.poll());
            return pending.isEmpty() ? null : pending;
        });
        Long startedAt = startedAtRef.get();
        if (cfg.debug && startedAt != null)
            LOG.info("[jennyai] resposta textual do NPC {} recebida em {} ms (TTS fora do caminho crítico).",
                    r.npcId(), System.currentTimeMillis() - startedAt);
        List<NpcCommands.Cmd> cmds = NpcCommands.parse(r.commands());
        String responseText = r.message();
        if (responseText == null || responseText.isBlank()) {
            responseText = cmds.stream().map(NpcCommands.Cmd::spokenText)
                    .filter(text -> text != null && !text.isBlank()).findFirst().orElse(null);
            if (responseText == null && !cmds.isEmpty()) {
                JennyLang lang = npcLanguages.getOrDefault(r.npcId(), JennyLang.EN_US);
                responseText = JennyConfig.DEFAULT_COMMAND_ONLY_FALLBACK.equals(cfg.commandOnlyFallback)
                        ? JennyTranslations.tr(lang, "jennyai.line.command_only_fallback")
                        : cfg.commandOnlyFallback;
                LOG.warn("[jennyai] Player2 enviou animação sem texto; usando a frase de segurança configurada.");
            } else if (responseText != null && cfg.debug) {
                LOG.info("[jennyai] fala recuperada do campo spoken_text do comando.");
            }
        }
        deliver(r.npcId(), responseText);
        requestVoice(r.npcId(), responseText, r.audio());
        boolean aiRequestedAnimation = aiAnimationsOn(r.npcId()) && cmds.stream().anyMatch(c -> NpcCommands.PLAY.equals(c.name()));
        boolean aiRequestedSceneAction = cfg.enablePleasureHorizonsScenes && cmds.stream().anyMatch(c ->
                NpcCommands.PROPOSE_SCENE.equals(c.name()) || NpcCommands.ACCEPT_SCENE.equals(c.name())
                        || NpcCommands.DECLINE_SCENE.equals(c.name()));
        MinecraftServer s = server;
        if (s == null) return;
        s.execute(() -> {
            if ((cfg.enableAnimations && cfg.enableAiAnimations) || cfg.enablePleasureHorizonsScenes)
                for (NpcCommands.Cmd c : cmds) runCommand(r.npcId(), c);
            LivingEntity jenny = entityFor(r.npcId());
            if (jenny != null) {
                if (cfg.enableEmotions && "jenny".equals(characterIdOf(jenny))) {
                    EmotionState jennyEmotion = emotionFor("jenny");
                    if (!aiRequestedAnimation && !aiRequestedSceneAction)
                        animations.playContextual(jenny, jennyEmotion.mood(), jennyEmotion.intensity());
                    animations.playExpressionSound(jenny, jennyEmotion.mood(), jennyEmotion.intensity());
                }
            }
        });
    }

    /**
     * O Orbe Studio usa "orbe" como pedido de voz local: o gateway ignora o
     * identificador e escolhe a melhor voz feminina pt-BR do Windows. Quando o
     * campo está vazio (padrão antigo), o mod fica sem pedir TTS; por isso o
     * vazio agora significa "orbe". Quem configurou outra voz continua com ela.
     */
    private String effectiveVoiceId() {
        String id = cfg.voiceId == null ? "" : cfg.voiceId.trim();
        return id.isEmpty() ? "orbe" : id;
    }

    private void requestVoice(String npcId, String spokenText, byte[] audio) {
        String voiceId = effectiveVoiceId();
        if (server == null || !npcToEntity.containsKey(npcId) || !cfg.enableVoice
                || spokenText == null || spokenText.isBlank()) {
            if (cfg.debug) LOG.info("[jennyai] voz não enfileirada (npc={}, habilitada={}, temTexto={}, voiceId={}).",
                    npcId, cfg.enableVoice, spokenText != null && !spokenText.isBlank(), voiceId);
            return;
        }
        if (cfg.debug) LOG.info("[jennyai] voz enfileirada para NPC {} (áudio no stream={}).",
                npcId, audio != null && audio.length > 0);
        long voiceQueuedAt = System.currentTimeMillis();
        voiceIo.execute(() -> {
            long voiceStartedAt = System.currentTimeMillis();
            if (cfg.debug) LOG.info("[jennyai] voz iniciou processamento apos {} ms na fila (npc={}).",
                    voiceStartedAt - voiceQueuedAt, npcId);
            byte[] output = audio;
            try {
                if (output == null) {
                    if (cfg.debug) LOG.info("[jennyai] stream sem áudio para {}; solicitando TTS separado.", npcId);
                    long ttsStartedAt = System.currentTimeMillis();
                    output = p2.speak(spokenText, voiceId);
                    if (cfg.debug) LOG.info("[jennyai] TTS terminou em {} ms para {} (audio={}).",
                            System.currentTimeMillis() - ttsStartedAt, npcId, output != null && output.length > 0);
                }
                if (output == null) {
                    LOG.warn("[jennyai] Player2 não devolveu áudio para esta fala; o texto continua normal.");
                    return;
                }
                if (cfg.debug) LOG.info("[jennyai] áudio pronto para {} ({} bytes).", npcId, output.length);
                if (cfg.debug) LOG.info("[jennyai] tempo total de processamento da voz: {} ms (npc={}).",
                        System.currentTimeMillis() - voiceQueuedAt, npcId);
                deliverVoice(npcId, output, voiceStartedAt);
            } catch (Exception e) {
                LOG.warn("[jennyai] não consegui gerar a voz pelo Player2: {}", e.toString());
            }
        });
    }
    private void deliverVoice(String npcId, byte[] audio, long voiceStartedAt) {
        if (!cfg.enableVoice || audio == null || audio.length == 0) return;
        UUID eid = npcToEntity.get(npcId);
        MinecraftServer s = server;
        if (eid == null || s == null) return;
        long dispatchQueuedAt = System.currentTimeMillis();
        s.execute(() -> {
            if (cfg.debug) LOG.info("[jennyai] despacho da voz aguardou {} ms (total={} ms, npc={}).",
                    System.currentTimeMillis() - dispatchQueuedAt, System.currentTimeMillis() - voiceStartedAt, npcId);
            Entity entity = entityFor(npcId);
            if (entity == null) return;
            for (ServerPlayer player : s.getPlayerList().getPlayers()) {
                if (player.serverLevel() == entity.level() && player.distanceToSqr(entity) <= 32.0 * 32.0)
                    ServerPlayNetworking.send(player, new JennyVoicePayload(audio));
            }
        });
    }

    private LivingEntity entityFor(String npcId) {
        UUID eid = npcToEntity.get(npcId);
        MinecraftServer s = server;
        if (eid == null || s == null) return null;
        for (ServerLevel w : s.getAllLevels()) {
            Entity e = w.getEntity(eid);
            if (e instanceof LivingEntity le) return le;
        }
        return null;
    }

    /** Roda na thread do servidor. Toda validação acontece aqui: o que a IA pede nunca é executado sem checar. */
    private void runCommand(String npcId, NpcCommands.Cmd cmd) {
        LivingEntity jenny = entityFor(npcId);
        if (jenny == null) return;
        String characterId = characterIdOf(jenny);
        List<String> characterAnimations = allowedAnimationsFor(characterId);
        if ((NpcCommands.PLAY.equals(cmd.name()) || NpcCommands.STOP.equals(cmd.name()))
                && (!cfg.enableAnimations || !cfg.enableAiAnimations || characterAnimations.isEmpty())) {
            LOG.warn("[jennyai] comando de animação recusado para {}: não há assets validados/ativados.", characterName(characterId));
            return;
        }

        if (cfg.enablePleasureHorizonsScenes && switch (cmd.name()) {
            case NpcCommands.PROPOSE_SCENE, NpcCommands.ACCEPT_SCENE, NpcCommands.DECLINE_SCENE -> true;
            default -> false;
        }) {
            runSceneCommand(jenny, cmd);
            return;
        }

        long now = System.currentTimeMillis();
        Long last = lastAnim.get(jenny.getUUID());
        if (last != null && now - last < cfg.animationCooldownMs) {
            LOG.info("[jennyai] IA pediu '{}' cedo demais (intervalo mínimo {} ms); ignorado.",
                    cmd.name(), cfg.animationCooldownMs);
            return;
        }

        switch (cmd.name()) {
            case NpcCommands.PLAY -> {
                String anim = cmd.animation();
                if (anim == null || characterAnimations.stream().noneMatch(a -> a.equalsIgnoreCase(anim))) {
                    LOG.warn("[jennyai] IA pediu animação não permitida: '{}'; ignorado.", anim);
                    return;
                }
                lastAnim.put(jenny.getUUID(), now);
                animations.rememberExternalAnimation(jenny.getUUID(), anim);
                if (cfg.dryRun) {
                    LOG.info("[jennyai] dryRun: a IA pediu '{}'.", anim);
                    return;
                }
                LOG.info("[jennyai] IA pediu '{}': {}", anim,
                        animations.playExplicit(jenny, anim, AnimationManager.Priority.AI));
            }
            case NpcCommands.STOP -> {
                lastAnim.put(jenny.getUUID(), now);
                if (cfg.dryRun) {
                    LOG.info("[jennyai] dryRun: a IA pediu para parar a animação.");
                    return;
                }
                LOG.info("[jennyai] IA pediu para parar a animação: {}",
                        animations.stopExplicit(jenny, AnimationManager.Priority.AI));
            }
            default -> LOG.warn("[jennyai] comando desconhecido da IA: '{}'; ignorado.", cmd.name());
        }
    }

    private void runSceneCommand(LivingEntity jenny, NpcCommands.Cmd cmd) {
        long now = System.currentTimeMillis();
        if (cmd.spokenText() == null || cmd.spokenText().isBlank()) {
            LOG.warn("[jennyai] função de cena sem spoken_text; ignorada por segurança.");
            return;
        }
        ServerPlayer player = null;
        UUID playerId = sceneConsents.playerForJenny(jenny.getUUID(), now);
        if (playerId != null && jenny.level() instanceof ServerLevel level)
            player = level.getServer().getPlayerList().getPlayer(playerId);
        if (player == null && jenny.level() instanceof ServerLevel level) {
            player = level.players().stream().filter(p -> p.distanceToSqr(jenny) <= cfg.hearingRadius * cfg.hearingRadius)
                    .min(Comparator.comparingDouble(p -> p.distanceToSqr(jenny))).orElse(null);
        }
        if (player == null) return;
        String characterId = characterIdOf(jenny);

        switch (cmd.name()) {
            case NpcCommands.PROPOSE_SCENE -> {
                if (relationships.snapshot(player.getUUID(), characterId).level() < RelationshipManager.Level.GIRLFRIEND.ordinal()) {
                    LOG.info("[jennyai] convite de cena ignorado: relacionamento abaixo de namorada.");
                    return;
                }
                if (relationships.snapshot(player.getUUID(), characterId).proposalPending()) return;
                if (Boolean.TRUE.equals(bridge.inScene(jenny))) {
                    LOG.info("[jennyai] convite de cena ignorado: {} já está em uma cena do Pleasure Horizons.",
                            characterName(characterId));
                    return;
                }
                SceneConsentManager.Result result = sceneConsents.propose(player.getUUID(), jenny.getUUID(), now);
                if (result == SceneConsentManager.Result.CREATED) {
                    sendCharacterReactionKey(player, characterId, "jennyai.line.scene_confirm");
                }
            }
            case NpcCommands.ACCEPT_SCENE -> {
                if (!sceneConsents.hasPlayerRequest(player.getUUID(), now)) return;
                if (sceneConsents.consentFromJenny(player.getUUID(), now) == SceneConsentManager.Result.CREATED) {
                    startConsensualScene(player, jenny, characterId);
                }
            }
            case NpcCommands.DECLINE_SCENE -> {
                if (!sceneConsents.hasPlayerRequest(player.getUUID(), now)) return;
                sceneConsents.decline(player.getUUID(), now);
                sendCharacterReaction(player, characterId, cmd.spokenText() + " "
                        + msg(player, "jennyai.line.scene_cancelled_suffix"));
            }
            default -> { }
        }
    }

    private void deliver(String npcId, String message) {
        UUID eid = npcToEntity.get(npcId);
        MinecraftServer s = server;
        if (eid == null || s == null || message == null || message.isBlank()) return;
        s.execute(() -> {
            for (ServerLevel w : s.getAllLevels()) {
                Entity e = w.getEntity(eid);
                if (e == null) continue;
                String characterId = e instanceof LivingEntity living ? characterIdOf(living) : "jenny";
                Component t = Component.literal("<" + characterName(characterId) + "> ").withStyle(ChatFormatting.LIGHT_PURPLE)
                        .append(Component.literal(message).withStyle(ChatFormatting.WHITE));
                for (ServerPlayer p : w.players()) {
                    if (p.distanceToSqr(e) <= 32.0 * 32.0) p.sendSystemMessage(t);
                }
                return;
            }
        });
    }
}

