package dev.jennyai;

/**
 * Gates locais das ações do menu. A mesma avaliação decide o que aparece
 * habilitado no menu e o que o servidor aceita ao executar, para as duas
 * pontas nunca discordarem. Nenhuma regra aqui conhece Minecraft.
 */
public final class NpcActionGate {
    /** RelationshipManager.Level.GIRLFRIEND.ordinal(). */
    public static final int INTIMACY_MIN_LEVEL = 2;
    public static final double INTIMACY_MIN_DESIRE = 25.0;
    public static final double INTIMACY_MAX_DISTANCE_SQUARED = 16.0;
    public static final long INTIMACY_COOLDOWN_MS = 600_000L;

    public enum Reason {
        IN_SCENE,
        GIFT_MISSING,
        POSES_UNAVAILABLE,
        RELATIONSHIP_TOO_LOW,
        PROPOSAL_PENDING,
        SCENES_DISABLED,
        SLEEPING,
        TOO_FAR,
        INTIMACY_COOLDOWN,
        NOT_PRIVATE,
        DESIRE_TOO_LOW,
        SCENE_INVITE_PENDING;

        private final String key = "jennyai.reason." + name().toLowerCase(java.util.Locale.ROOT);

        public String menuKey() {
            return key + ".menu";
        }

        public String actionKey() {
            return key + ".action";
        }

        /** Compatibilidade com testes e chamadas antigas; o servidor usa as chaves acima. */
        public String menuMessage() {
            return JennyTranslations.tr(JennyLang.PT_BR, menuKey());
        }

        public String actionMessage() {
            return JennyTranslations.tr(JennyLang.PT_BR, actionKey());
        }
    }

    private NpcActionGate() {
    }

    /** Devolve o primeiro motivo que bloqueia a ação, ou {@code null} se ela está liberada. */
    public static Reason evaluate(String action, ActionContext context) {
        if (context.inScene()) return Reason.IN_SCENE;
        if (JennyMenuActions.GIFT.equals(action)) {
            return context.giftPoints() > 0 ? null : Reason.GIFT_MISSING;
        }
        if (JennyMenuActions.SIT.equals(action) && !context.posesAvailable()) return Reason.POSES_UNAVAILABLE;
        if (!JennyMenuActions.INTIMACY.equals(action)) return null;

        if (context.relationshipLevel() < INTIMACY_MIN_LEVEL) return Reason.RELATIONSHIP_TOO_LOW;
        if (context.proposalPending()) return Reason.PROPOSAL_PENDING;
        if (!context.scenesEnabled()) return Reason.SCENES_DISABLED;
        if (context.sleeping()) return Reason.SLEEPING;
        if (context.distanceSquared() > INTIMACY_MAX_DISTANCE_SQUARED) return Reason.TOO_FAR;
        if (context.lastIntimacyAt() > 0L
                && context.now() - context.lastIntimacyAt() < INTIMACY_COOLDOWN_MS) {
            return Reason.INTIMACY_COOLDOWN;
        }
        if (!context.privatePlace()) return Reason.NOT_PRIVATE;
        if (context.desire() < INTIMACY_MIN_DESIRE) return Reason.DESIRE_TOO_LOW;
        if (context.sceneInvitePending()) return Reason.SCENE_INVITE_PENDING;
        return null;
    }
}
