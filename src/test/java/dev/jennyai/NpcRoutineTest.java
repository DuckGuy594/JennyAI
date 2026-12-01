package dev.jennyai;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class NpcRoutineTest {
    @Test
    void defaultWindowCoversTheNightAndStopsAtSunrise() {
        assertFalse(NpcRoutine.isSleepWindow(6_000L, 13_000, 23_000));
        assertTrue(NpcRoutine.isSleepWindow(13_000L, 13_000, 23_000));
        assertTrue(NpcRoutine.isSleepWindow(18_000L, 13_000, 23_000));
        assertFalse(NpcRoutine.isSleepWindow(23_000L, 13_000, 23_000));
        assertFalse(NpcRoutine.isSleepWindow(0L, 13_000, 23_000));
    }

    @Test
    void windowCanCrossMidnight() {
        assertTrue(NpcRoutine.isSleepWindow(22_000L, 22_000, 6_000));
        assertTrue(NpcRoutine.isSleepWindow(23_500L, 22_000, 6_000));
        assertTrue(NpcRoutine.isSleepWindow(5_999L, 22_000, 6_000));
        assertFalse(NpcRoutine.isSleepWindow(6_000L, 22_000, 6_000));
        assertFalse(NpcRoutine.isSleepWindow(12_000L, 22_000, 6_000));
    }

    @Test
    void dayTimeWrapsAfterFullDays() {
        assertTrue(NpcRoutine.isSleepWindow(24_000L + 15_000L, 13_000, 23_000));
        assertFalse(NpcRoutine.isSleepWindow(24_000L + 5_000L, 13_000, 23_000));
    }

    @Test
    void equalTimesDisableTheWindow() {
        assertFalse(NpcRoutine.isSleepWindow(18_000L, 13_000, 13_000));
    }

    @Test
    void visitWindowAcceptsTheStartAndTheConfiguredRange() {
        assertTrue(NpcRoutine.isWithinWindow(1_000L, 1_000, 1_200));
        assertTrue(NpcRoutine.isWithinWindow(2_199L, 1_000, 1_200));
        assertFalse(NpcRoutine.isWithinWindow(2_201L, 1_000, 1_200));
        assertFalse(NpcRoutine.isWithinWindow(500L, 1_000, 1_200));
    }

    @Test
    void visitWindowWrapsAcrossMidnight() {
        assertTrue(NpcRoutine.isWithinWindow(23_900L, 23_000, 2_000));
        assertTrue(NpcRoutine.isWithinWindow(500L, 23_000, 2_000));
        assertFalse(NpcRoutine.isWithinWindow(2_001L, 23_000, 2_000));
    }
}
