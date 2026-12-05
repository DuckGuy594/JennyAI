package dev.jennyai;

import com.google.gson.Gson;
import com.google.gson.reflect.TypeToken;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.lang.reflect.Type;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class JennyTranslationsTest {
    private static final Gson GSON = new Gson();
    private static final Type MAP_TYPE = new TypeToken<Map<String, String>>() { }.getType();

    @Test
    void allLanguageFilesShareTheSameKeys() throws Exception {
        Map<String, String> reference = load("en_us");
        assertNotNull(reference);
        assertFalse(reference.isEmpty());
        for (JennyLang lang : JennyLang.values()) {
            Map<String, String> current = load(lang.code());
            assertNotNull(current, lang.code());
            assertEquals(reference.keySet(), current.keySet(), lang.code());
        }
    }

    @Test
    void serverTranslationsFormatPlaceholders() {
        String text = JennyTranslations.tr(JennyLang.RU_RU, "jennyai.msg.jenny_not_found", 16);
        assertTrue(text.contains("16"), text);
        assertFalse(text.contains("%s"), text);
        assertTrue(JennyTranslations.tr(JennyLang.PT_BR, "jennyai.msg.jenny_not_found", 16).contains("16"));
    }

    @Test
    void unreachableMessageNamesTheBackendWithoutTheOldAppName() throws Exception {
        for (JennyLang lang : JennyLang.values()) {
            Map<String, String> map = load(lang.code());
            assertNotNull(map, lang.code());
            String template = map.get("jennyai.msg.player2.unreachable");
            assertNotNull(template, lang.code());
            assertTrue(template.contains("%s"), lang.code());
            assertFalse(template.contains("JennyAI Local"), lang.code());
            String formatted = JennyTranslations.tr(lang, "jennyai.msg.player2.unreachable", "Orbe Studio");
            assertTrue(formatted.contains("Orbe Studio"), lang.code());
            assertFalse(formatted.contains("%s"), lang.code());
        }
    }

    @Test
    void unknownKeysFallBackToTheKey() {
        assertEquals("jennyai.missing.key", JennyTranslations.tr(JennyLang.ES_ES, "jennyai.missing.key"));
    }

    @Test
    void allLevelsAndProposalsExistInEveryLanguage() throws Exception {
        Set<String> required = Set.of(
                "jennyai.level.0", "jennyai.level.1", "jennyai.level.2", "jennyai.level.3",
                "jennyai.mood.calma", "jennyai.mood.feliz", "jennyai.mood.triste",
                "jennyai.mood.curiosa", "jennyai.mood.surpresa", "jennyai.mood.irritada",
                "jennyai.mood.sonolenta",
                "jennyai.line.proposal.1", "jennyai.line.proposal.2", "jennyai.line.proposal.3",
                "jennyai.reason.in_scene.menu", "jennyai.reason.in_scene.action",
                "jennyai.bridge.available", "jennyai.status.text");
        for (JennyLang lang : JennyLang.values()) {
            Map<String, String> map = load(lang.code());
            assertNotNull(map, lang.code());
            for (String key : required) {
                assertTrue(map.containsKey(key), lang.code() + " is missing " + key);
            }
        }
    }

    private static Map<String, String> load(String code) throws Exception {
        String path = "/assets/jennyai/lang/" + code + ".json";
        try (InputStream stream = JennyTranslationsTest.class.getResourceAsStream(path)) {
            assertNotNull(stream, path);
            try (InputStreamReader reader = new InputStreamReader(stream, StandardCharsets.UTF_8)) {
                return GSON.fromJson(reader, MAP_TYPE);
            }
        }
    }
}
