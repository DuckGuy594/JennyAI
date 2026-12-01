package dev.jennyai;

import org.junit.jupiter.api.Test;

import static dev.jennyai.NpcActionGate.Reason.DESIRE_TOO_LOW;
import static dev.jennyai.NpcActionGate.Reason.GIFT_MISSING;
import static dev.jennyai.NpcActionGate.Reason.INTIMACY_COOLDOWN;
import static dev.jennyai.NpcActionGate.Reason.IN_SCENE;
import static dev.jennyai.NpcActionGate.Reason.NOT_PRIVATE;
import static dev.jennyai.NpcActionGate.Reason.POSES_UNAVAILABLE;
import static dev.jennyai.NpcActionGate.Reason.PROPOSAL_PENDING;
import static dev.jennyai.NpcActionGate.Reason.RELATIONSHIP_TOO_LOW;
import static dev.jennyai.NpcActionGate.Reason.SCENES_DISABLED;
import static dev.jennyai.NpcActionGate.Reason.SCENE_INVITE_PENDING;
import static dev.jennyai.NpcActionGate.Reason.SLEEPING;
import static dev.jennyai.NpcActionGate.Reason.TOO_FAR;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class NpcActionGateTest {
    private static final long NOW = 2_000_000L;

    private static ActionContext.Builder readyForIntimacy() {
        return ActionContext.builder()
                .relationshipLevel(NpcActionGate.INTIMACY_MIN_LEVEL)
                .proposalPending(false)
                .scenesEnabled(true)
                .inScene(false)
                .sleeping(false)
                .distanceSquared(4.0)
                .now(NOW)
                .lastIntimacyAt(0L)
                .privatePlace(true)
                .desire(50.0)
                .sceneInvitePending(false)
                .giftPoints(0);
    }

    private static NpcActionGate.Reason intimacy(ActionContext.Builder context) {
        return NpcActionGate.evaluate(JennyMenuActions.INTIMACY, context.build());
    }

    @Test
    void giftNeedsAValidPresent() {
        assertEquals(GIFT_MISSING, NpcActionGate.evaluate(JennyMenuActions.GIFT,
                readyForIntimacy().giftPoints(0).build()));
        assertNull(NpcActionGate.evaluate(JennyMenuActions.GIFT,
                readyForIntimacy().giftPoints(15).build()));
    }

    @Test
    void sittingIsBlockedWhenPosesAreUnavailable() {
        assertEquals(POSES_UNAVAILABLE, NpcActionGate.evaluate(JennyMenuActions.SIT,
                readyForIntimacy().posesAvailable(false).build()));
        assertNull(NpcActionGate.evaluate(JennyMenuActions.SIT,
                readyForIntimacy().posesAvailable(true).build()));
        assertNull(NpcActionGate.evaluate(JennyMenuActions.FOLLOW,
                readyForIntimacy().posesAvailable(false).build()));
    }

    @Test
    void inSceneBlocksEveryMenuAction() {
        ActionContext context = readyForIntimacy()
                .inScene(true)
                .relationshipLevel(0)
                .proposalPending(true)
                .scenesEnabled(false)
                .sleeping(true)
                .distanceSquared(100.0)
                .lastIntimacyAt(NOW)
                .privatePlace(false)
                .desire(0.0)
                .sceneInvitePending(true)
                .giftPoints(0)
                .build();

        for (String action : JennyMenuActions.ORDER) {
            assertEquals(IN_SCENE, NpcActionGate.evaluate(action, context), action);
        }
        assertEquals(IN_SCENE, NpcActionGate.evaluate("unknown", context));
    }

    @Test
    void intimacyReasonsFollowMenuOrder() {
        ActionContext.Builder context = readyForIntimacy()
                .relationshipLevel(1)
                .proposalPending(true)
                .scenesEnabled(false)
                .sleeping(true)
                .distanceSquared(100.0)
                .lastIntimacyAt(NOW - 1L)
                .privatePlace(false)
                .desire(0.0)
                .sceneInvitePending(true);

        assertEquals(RELATIONSHIP_TOO_LOW, intimacy(context));
        context.relationshipLevel(NpcActionGate.INTIMACY_MIN_LEVEL);
        assertEquals(PROPOSAL_PENDING, intimacy(context));
        context.proposalPending(false);
        assertEquals(SCENES_DISABLED, intimacy(context));
        context.scenesEnabled(true);
        assertEquals(SLEEPING, intimacy(context));
        context.sleeping(false);
        assertEquals(TOO_FAR, intimacy(context));
        context.distanceSquared(NpcActionGate.INTIMACY_MAX_DISTANCE_SQUARED);
        assertEquals(INTIMACY_COOLDOWN, intimacy(context));
        context.lastIntimacyAt(0L);
        assertEquals(NOT_PRIVATE, intimacy(context));
        context.privatePlace(true);
        assertEquals(DESIRE_TOO_LOW, intimacy(context));
        context.desire(NpcActionGate.INTIMACY_MIN_DESIRE);
        assertEquals(SCENE_INVITE_PENDING, intimacy(context));
        context.sceneInvitePending(false);
        assertNull(intimacy(context));
    }

    @Test
    void distanceBoundaryIsInclusive() {
        assertNull(intimacy(readyForIntimacy().distanceSquared(NpcActionGate.INTIMACY_MAX_DISTANCE_SQUARED)));
        assertEquals(TOO_FAR, intimacy(readyForIntimacy().distanceSquared(16.000001)));
    }

    @Test
    void cooldownBoundaryExpiresExactlyAtTenMinutes() {
        assertEquals(INTIMACY_COOLDOWN, intimacy(readyForIntimacy()
                .lastIntimacyAt(NOW - NpcActionGate.INTIMACY_COOLDOWN_MS + 1L)));
        assertNull(intimacy(readyForIntimacy()
                .lastIntimacyAt(NOW - NpcActionGate.INTIMACY_COOLDOWN_MS)));
    }

    @Test
    void desireBoundaryIsInclusive() {
        assertNull(intimacy(readyForIntimacy().desire(NpcActionGate.INTIMACY_MIN_DESIRE)));
        assertEquals(DESIRE_TOO_LOW, intimacy(readyForIntimacy().desire(24.999)));
    }

    @Test
    void otherActionsIgnoreIntimacyBlockers() {
        ActionContext context = readyForIntimacy()
                .relationshipLevel(0)
                .proposalPending(true)
                .scenesEnabled(false)
                .sleeping(true)
                .distanceSquared(100.0)
                .lastIntimacyAt(NOW)
                .privatePlace(false)
                .desire(0.0)
                .sceneInvitePending(true)
                .build();

        for (String action : JennyMenuActions.ORDER) {
            if (JennyMenuActions.INTIMACY.equals(action) || JennyMenuActions.GIFT.equals(action)) continue;
            assertNull(NpcActionGate.evaluate(action, context), action);
        }
    }

    @Test
    void reasonMessagesArePreserved() {
        assertMessages(IN_SCENE, "Estou ocupada agora.", "Estou ocupada agora.");
        assertMessages(GIFT_MISSING, "Segure um presente na mão.", "Segure um presente na mão.");
        assertMessages(POSES_UNAVAILABLE, "Poses indisponíveis nesta versão do Pleasure Horizons.",
                "Não consigo mexer na pose nesta versão do Pleasure Horizons.");
        assertMessages(RELATIONSHIP_TOO_LOW, "Precisamos de mais confiança.",
                "Precisamos de mais confiança antes disso.");
        assertMessages(PROPOSAL_PENDING, "Responda a proposta pendente primeiro.",
                "Responda a proposta pendente primeiro.");
        assertMessages(SCENES_DISABLED, "As cenas do Pleasure Horizons estão desativadas.",
                "As cenas do Pleasure Horizons estão desativadas.");
        assertMessages(SLEEPING, "Ela está dormindo.", "Estou dormindo... me chama quando eu acordar.");
        assertMessages(TOO_FAR, "Precisamos estar mais perto.", "Precisamos estar mais perto.");
        assertMessages(INTIMACY_COOLDOWN, "Ela precisa de um tempo.",
                "Preciso de um tempo para mim... vamos conversar mais um pouco.");
        assertMessages(NOT_PRIVATE, "Precisamos de um lugar mais reservado.",
                "Precisamos de um lugar mais reservado.");
        assertMessages(DESIRE_TOO_LOW, "Ela ainda não está no clima.",
                "Ainda não estou no clima. Vamos conversar mais.");
        assertMessages(SCENE_INVITE_PENDING, "Já existe um convite de cena aguardando.",
                "Já existe um convite de cena aguardando.");
    }

    private static void assertMessages(NpcActionGate.Reason reason, String menu, String action) {
        assertEquals(menu, reason.menuMessage(), reason.name() + " (menu)");
        assertEquals(action, reason.actionMessage(), reason.name() + " (ação)");
    }
}
