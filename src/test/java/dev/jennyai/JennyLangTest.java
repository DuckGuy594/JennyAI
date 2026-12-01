package dev.jennyai;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class JennyLangTest {
    @Test
    void resolvesExplicitConfigBeforeClientLocale() {
        assertEquals(JennyLang.RU_RU, JennyLang.resolve("ru_ru", "en_us"));
        assertEquals(JennyLang.ES_ES, JennyLang.resolve("es_es", "pt_br"));
    }

    @Test
    void autoUsesClientLocale() {
        assertEquals(JennyLang.PT_BR, JennyLang.resolve(JennyLang.AUTO, "pt_br"));
        assertEquals(JennyLang.RU_RU, JennyLang.resolve("", "ru_ru"));
        assertEquals(JennyLang.EN_US, JennyLang.resolve(null, "en_us"));
    }

    @Test
    void mapsLanguageVariantsAndIndexes() {
        assertEquals(JennyLang.PT_BR, JennyLang.fromCode("pt-BR"));
        assertEquals(JennyLang.ES_ES, JennyLang.fromCode("es_mx"));
        assertEquals(JennyLang.RU_RU, JennyLang.fromCode("ru"));
        assertEquals(JennyLang.EN_US, JennyLang.fromCode("de_de"));
        assertEquals(0, JennyLang.PT_BR.index() - 1);
        assertEquals(JennyLang.RU_RU, JennyLang.fromIndex(4));
        assertEquals(JennyLang.EN_US, JennyLang.fromIndex(99));
    }

    @Test
    void everyLanguageHasAShortInstruction() {
        for (JennyLang lang : JennyLang.values()) {
            assertFalse(lang.instruction().isBlank(), lang.name());
            assertTrue(lang.instruction().split("\\s+").length <= 3, lang.name());
        }
    }
}
