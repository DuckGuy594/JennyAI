package dev.jennyai;

import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PleasureHorizonsBridgeTest {
    private final PleasureHorizonsBridge bridge =
            new PleasureHorizonsBridge(LoggerFactory.getLogger(PleasureHorizonsBridgeTest.class));

    @Test
    void detectsAndUsesPoseMethods() {
        WithPoses girl = new WithPoses();

        assertTrue(bridge.posesAvailable(girl));
        assertTrue(bridge.followStateAvailable(girl));
        assertEquals(PleasureHorizonsBridge.Result.OK, bridge.setSitting(girl, true));
        assertEquals(Boolean.TRUE, bridge.isSitting(girl));
        assertEquals(PleasureHorizonsBridge.Result.OK, bridge.setFollowState(girl, true));
        assertEquals(Boolean.TRUE, bridge.followState(girl));
        assertEquals(PleasureHorizonsBridge.Result.OK, bridge.setSitting(girl, false));
        assertEquals(Boolean.FALSE, bridge.isSitting(girl));
    }

    @Test
    void missingPoseMethodsDisablePosesWithoutThrowing() {
        WithoutPoses girl = new WithoutPoses();

        assertFalse(bridge.posesAvailable(girl));
        assertFalse(bridge.followStateAvailable(girl));
        assertEquals(PleasureHorizonsBridge.Result.UNAVAILABLE, bridge.setSitting(girl, true));
        assertNull(bridge.isSitting(girl));
        assertEquals(PleasureHorizonsBridge.Result.UNAVAILABLE, bridge.setFollowState(girl, true));
        assertNull(bridge.followState(girl));
    }

    @Test
    void partialPoseApiIsTreatedAsUnavailable() {
        OnlySetter girl = new OnlySetter();

        assertFalse(bridge.posesAvailable(girl));
        assertEquals(PleasureHorizonsBridge.Result.UNAVAILABLE, bridge.setSitting(girl, true));
        assertNull(bridge.isSitting(girl));
    }

    static final class WithPoses {
        private boolean sitting;
        private boolean following;

        public void q(boolean value) {
            sitting = value;
        }

        public boolean E() {
            return sitting;
        }

        public void a(boolean value) {
            following = value;
        }

        public boolean a() {
            return following;
        }
    }

    static final class WithoutPoses {
    }

    static final class OnlySetter {
        public void q(boolean value) {
        }
    }
}
