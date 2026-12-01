package dev.jennyai;

import dev.jennyai.morphfixture.FakeMorphManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PleasureHorizonsMorphTest {
    private PleasureHorizonsMorph morph;

    @BeforeEach
    void setUp() {
        FakeMorphManager.current = "";
        morph = new PleasureHorizonsMorph(LoggerFactory.getLogger(PleasureHorizonsMorphTest.class),
                new String[]{"dev.jennyai.morphfixture.FakeMorphManager"},
                new String[]{"dev.jennyai.morphfixture.FakeWorldData"});
    }

    @Test
    void appliesExactIdAndUnmorphs() {
        assertTrue(morph.isAvailable());
        assertEquals(List.of("ellie", "jenny"), morph.availableIdsInternal(new Object()));

        assertEquals(PleasureHorizonsMorph.Result.OK,
                morph.morphInternal(new Object(), new Object(), "JENNY"));
        assertEquals("jenny", FakeMorphManager.current);
        assertEquals("jenny", morph.currentIdInternal(new Object()));

        assertEquals(PleasureHorizonsMorph.Result.OK, morph.unmorphInternal(new Object()));
        assertEquals("", FakeMorphManager.current);
        assertEquals(PleasureHorizonsMorph.Result.NOT_MORPHED, morph.unmorphInternal(new Object()));
    }

    @Test
    void rejectsUnknownIdWithoutChangingThePlayer() {
        assertEquals(PleasureHorizonsMorph.Result.UNKNOWN_ID,
                morph.morphInternal(new Object(), new Object(), "nao-existe"));
        assertEquals("", FakeMorphManager.current);
    }

    @Test
    void missingApiDegradesToUnavailable() {
        PleasureHorizonsMorph missing = new PleasureHorizonsMorph(
                LoggerFactory.getLogger(PleasureHorizonsMorphTest.class),
                new String[]{"dev.jennyai.morphfixture.DoesNotExist"},
                new String[]{"dev.jennyai.morphfixture.DoesNotExist"});

        assertFalse(missing.isAvailable());
        assertEquals(PleasureHorizonsMorph.Result.UNAVAILABLE,
                missing.morphInternal(new Object(), new Object(), "jenny"));
        assertEquals(PleasureHorizonsMorph.Result.UNAVAILABLE, missing.unmorphInternal(new Object()));
        assertEquals(List.of(), missing.availableIdsInternal(new Object()));
    }
}
