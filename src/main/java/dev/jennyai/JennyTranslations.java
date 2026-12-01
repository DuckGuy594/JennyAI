package dev.jennyai;

import com.google.gson.Gson;
import com.google.gson.reflect.TypeToken;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Traduções do servidor. O cliente usa Component.translatable para a interface;
 * mensagens de chat, comandos e falas roteirizadas são resolvidas aqui para o
 * idioma escolhido para a IA, sem exigir resource pack no cliente.
 */
public final class JennyTranslations {
    private static final Gson GSON = new Gson();
    private static final Map<String, Map<String, String>> CACHE = new ConcurrentHashMap<>();
    private static final TypeToken<Map<String, String>> MAP_TYPE = new TypeToken<>() { };

    private JennyTranslations() {
    }

    public static String tr(JennyLang lang, String key, Object... args) {
        JennyLang effective = lang == null ? JennyLang.EN_US : lang;
        String template = lookup(effective.code(), key);
        if (template == null) template = lookup(JennyLang.EN_US.code(), key);
        if (template == null) template = lookup(JennyLang.PT_BR.code(), key);
        if (template == null) return key;
        try {
            return String.format(Locale.ROOT, template, args);
        } catch (RuntimeException ignored) {
            return template;
        }
    }

    public static String tr(String code, String key, Object... args) {
        return tr(JennyLang.fromCode(code), key, args);
    }

    public static String lookup(String code, String key) {
        Map<String, String> map = load(code);
        String value = map.get(key);
        return value == null || value.isBlank() ? null : value;
    }

    private static Map<String, String> load(String code) {
        String normalized = JennyLang.fromCode(code).code();
        return CACHE.computeIfAbsent(normalized, JennyTranslations::read);
    }

    private static Map<String, String> read(String code) {
        String path = "/assets/jennyai/lang/" + code + ".json";
        try (InputStream stream = JennyTranslations.class.getResourceAsStream(path)) {
            if (stream == null) return Collections.emptyMap();
            try (InputStreamReader reader = new InputStreamReader(stream, StandardCharsets.UTF_8)) {
                Map<String, String> parsed = GSON.fromJson(reader, MAP_TYPE.getType());
                return parsed == null ? Collections.emptyMap() : Map.copyOf(parsed);
            }
        } catch (Exception ignored) {
            return Collections.emptyMap();
        }
    }
}
