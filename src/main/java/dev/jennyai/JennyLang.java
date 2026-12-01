package dev.jennyai;

import java.util.Locale;

/** Idiomas suportados pelo addon e instruções compactas enviadas ao Player2. */
public enum JennyLang {
    PT_BR("pt_br", "Português (Brasil)", "Responda em português."),
    EN_US("en_us", "English", "Reply in English."),
    ES_ES("es_es", "Español", "Responde en español."),
    RU_RU("ru_ru", "Русский", "Отвечай по-русски.");

    public static final String AUTO = "auto";

    private final String code;
    private final String displayName;
    private final String instruction;

    JennyLang(String code, String displayName, String instruction) {
        this.code = code;
        this.displayName = displayName;
        this.instruction = instruction;
    }

    public String code() {
        return code;
    }

    public String displayName() {
        return displayName;
    }

    /** Instrução curta (3 palavras) anexada ao system prompt do NPC. */
    public String instruction() {
        return instruction;
    }

    /** Índice usado pelo botão cíclico do painel: 0 = Auto, 1..4 = idiomas. */
    public int index() {
        return ordinal() + 1;
    }

    public static JennyLang fromIndex(int index) {
        return switch (index) {
            case 1 -> PT_BR;
            case 2 -> EN_US;
            case 3 -> ES_ES;
            case 4 -> RU_RU;
            default -> EN_US;
        };
    }

    public static JennyLang fromCode(String code) {
        if (code == null) return EN_US;
        String normalized = code.trim().toLowerCase(Locale.ROOT).replace('-', '_');
        return switch (normalized) {
            case "pt", "pt_br", "pt_pt", "portuguese", "portugues", "português" -> PT_BR;
            case "es", "es_es", "es_mx", "es_ar", "spanish", "espanol", "español" -> ES_ES;
            case "ru", "ru_ru", "russian", "russkiy", "русский" -> RU_RU;
            default -> EN_US;
        };
    }

    /** Valor salvo em config/jennyai.json. */
    public String configValue() {
        return code;
    }

    /** Resolve o idioma efetivo a partir do valor da config e do locale informado pelo cliente. */
    public static JennyLang resolve(String configured, String clientLocale) {
        if (configured != null && !configured.isBlank() && !AUTO.equalsIgnoreCase(configured.trim())) {
            return fromCode(configured);
        }
        return fromCode(clientLocale);
    }
}
