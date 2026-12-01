package dev.jennyai;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class NpcNeedsTest {
    private static final long NOW = 2_000_000L;

    @Test
    void clampKeepsMetersBetweenZeroAndHundred() {
        NpcNeeds needs = new NpcNeeds();
        needs.energy = 150.0;
        needs.social = -20.0;
        needs.fun = 100.1;
        needs.desire = -0.1;

        needs.normalize();

        assertEquals(100.0, needs.energy, 1e-9);
        assertEquals(0.0, needs.social, 1e-9);
        assertEquals(100.0, needs.fun, 1e-9);
        assertEquals(0.0, needs.desire, 1e-9);
    }

    @Test
    void addMethodsClampImmediately() {
        NpcNeeds needs = new NpcNeeds();
        needs.addEnergy(1_000.0);
        needs.addSocial(-1_000.0);
        needs.addFun(1_000.0);
        needs.addDesire(-1_000.0);

        assertEquals(100.0, needs.energy, 1e-9);
        assertEquals(0.0, needs.social, 1e-9);
        assertEquals(100.0, needs.fun, 1e-9);
        assertEquals(0.0, needs.desire, 1e-9);
    }

    @Test
    void tickDecaysMetersWhenAwayAndPublic() {
        NpcNeeds needs = new NpcNeeds();

        needs.tick(10.0, 20.0, false, 0, false, false, NOW);

        assertEquals(65.5, needs.energy, 1e-9);
        assertEquals(55.0, needs.social, 1e-9);
        assertEquals(56.5, needs.fun, 1e-9);
        assertEquals(8.2, needs.desire, 1e-9);
        assertEquals(NOW, needs.updatedAt);
    }

    @Test
    void sleepingRestoresMoreEnergyThanSittingAndSittingMoreThanAwake() {
        NpcNeeds sleeping = new NpcNeeds();
        NpcNeeds sitting = new NpcNeeds();
        NpcNeeds awake = new NpcNeeds();

        sleeping.tick(5.0, 20.0, false, 0, false, true, NOW);
        sitting.tick(5.0, 20.0, false, 0, true, false, NOW);
        awake.tick(5.0, 20.0, false, 0, false, false, NOW);

        assertEquals(87.75, sleeping.energy, 1e-9);
        assertEquals(75.25, sitting.energy, 1e-9);
        assertEquals(67.75, awake.energy, 1e-9);
    }

    @Test
    void privatePlaceNearPlayerRaisesDesire() {
        NpcNeeds needs = new NpcNeeds();

        needs.tick(10.0, 4.0, true, 2, false, false, NOW);

        assertEquals(18.666666666666668, needs.desire, 1e-9);
    }

    @Test
    void publicPlaceLowersDesire() {
        NpcNeeds needs = new NpcNeeds();

        needs.tick(10.0, 4.0, false, 2, false, false, NOW);

        assertEquals(8.2, needs.desire, 1e-9);
    }

    @Test
    void recentIntimacyAddsCooldownDecay() {
        NpcNeeds needs = new NpcNeeds();
        needs.lastIntimacyAt = NOW - 100_000L;

        needs.tick(10.0, 4.0, true, 2, false, false, NOW);

        assertEquals(10.666666666666668, needs.desire, 1e-9);
    }

    @Test
    void cooldownExpiresAfterTenMinutes() {
        NpcNeeds needs = new NpcNeeds();
        needs.lastIntimacyAt = NOW - NpcActionGate.INTIMACY_COOLDOWN_MS;

        needs.tick(10.0, 4.0, true, 2, false, false, NOW);

        assertEquals(18.666666666666668, needs.desire, 1e-9);
    }

    @Test
    void nonPositiveMinutesDoesNothing() {
        NpcNeeds needs = new NpcNeeds();
        needs.energy = 42.0;
        needs.social = 43.0;
        needs.fun = 44.0;
        needs.desire = 45.0;
        needs.updatedAt = 123L;

        needs.tick(0.0, 4.0, true, 2, false, false, NOW);

        assertEquals(42.0, needs.energy, 1e-9);
        assertEquals(43.0, needs.social, 1e-9);
        assertEquals(44.0, needs.fun, 1e-9);
        assertEquals(45.0, needs.desire, 1e-9);
        assertEquals(123L, needs.updatedAt);
    }

    @Test
    void legacyVisitDayZeroWithoutVisitBecomesNeverVisited() {
        NpcNeeds needs = new NpcNeeds();
        needs.lastVisitDay = 0L;
        needs.lastVisitAt = 0L;

        needs.normalize();

        assertEquals(-1L, needs.lastVisitDay);
    }

    @Test
    void realVisitOnDayZeroIsPreserved() {
        NpcNeeds needs = new NpcNeeds();
        needs.lastVisitDay = 0L;
        needs.lastVisitAt = NOW;

        needs.normalize();

        assertEquals(0L, needs.lastVisitDay);
    }

    @Test
    void legacyMetMigratesToFirstMeetSeen() {
        NpcNeeds needs = new NpcNeeds();
        needs.met = true;
        needs.firstMeetSeen = false;

        needs.normalize();

        assertTrue(needs.firstMeetSeen);
    }

    @Test
    void newNpcKeepsFirstMeetPending() {
        NpcNeeds needs = new NpcNeeds();
        needs.met = false;
        needs.firstMeetSeen = false;

        needs.normalize();

        assertFalse(needs.firstMeetSeen);
    }
}
