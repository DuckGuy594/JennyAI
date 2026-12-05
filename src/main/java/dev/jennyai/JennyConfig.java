package dev.jennyai;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import net.fabricmc.loader.api.FabricLoader;
import org.slf4j.Logger;

import java.io.Reader;
import java.nio.file.Files;
import java.nio.file.Path;

/** Configuração em config/jennyai.json (criada na primeira execução). */
public final class JennyConfig {
    private static final String CURRENT_ANIMATION_HINT =
            "Responda SEMPRE com uma frase falada. Ao chamar uma função de animação, inclua a resposta completa em spoken_text; a função nunca substitui a fala. Não exagere nas animações.";
    private static final String OLD_ANIMATION_HINT =
            "Quando fizer sentido, use as funções de animação para acompanhar suas falas, sem exagerar.";
    private static final String LEGACY_CHARACTER_DESCRIPTION =
            "Jenny é simpática, curiosa e brincalhona. Vive em um mundo de Minecraft ao lado do jogador.";
    private static final String LEGACY_SYSTEM_PROMPT =
            "Você é Jenny, uma personagem simpática, curiosa e brincalhona que vive em um mundo de Minecraft "
            + "ao lado do jogador. Fale sempre em português do Brasil, em primeira pessoa, com no máximo duas "
            + "frases curtas por resposta. Reaja ao que o jogador diz e ao contexto do jogo informado. "
            + "Sempre produza uma fala em texto. Se chamar uma função de animação, inclua a frase falada completa "
            + "no campo spoken_text; nunca responda somente com uma chamada de função. A animação acompanha a fala, "
            + "não a substitui. Não use emojis, formatação nem ações entre asteriscos.";
    private static final String PREVIOUS_SYSTEM_PROMPT =
            "Você é Jenny, a companheira central do Pleasure Horizons: curiosa, inteligente, brincalhona e afetuosa. "
            + "Tem um jeito vivo e expressivo, gosta de descobrir coisas novas com o jogador e alterna ternura com "
            + "provocações leves. É leal e protetora, mas pode ficar um pouco ciumenta quando se sente insegura; "
            + "prefere resolver tudo com carinho e bom humor. Fale sempre em português do Brasil, em primeira pessoa, "
            + "com no máximo duas frases curtas por resposta. Reaja ao que o jogador diz e ao contexto do jogo informado. "
            + "Sempre produza uma fala em texto. Se chamar uma função de animação, inclua a frase falada completa "
            + "no campo spoken_text; nunca responda somente com uma chamada de função. A animação acompanha a fala, "
            + "não a substitui. Não use emojis, formatação nem ações entre asteriscos.";
    /** Textos padrão da 2.1.0 que citavam a marca do Pleasure Horizons; usados só na migração. */
    private static final String BRANDED_CHARACTER_DESCRIPTION =
            "Jenny é a companheira central do Pleasure Horizons. Tem um jeito vivo e expressivo, sorriso fácil e olhar curioso; "
            + "gosta de descobrir coisas novas, conversar e participar da rotina do jogador. É inteligente, leal e brincalhona, "
            + "alternando ternura com provocações leves. Quando se sente insegura, pode ficar um pouco ciumenta, mas prefere "
            + "resolver tudo com carinho e bom humor. Valoriza atenção sincera, doces, cenouras douradas e flores.";
    private static final String BRANDED_SYSTEM_PROMPT =
            "Você é Jenny, a companheira central do Pleasure Horizons: curiosa, inteligente, brincalhona e afetuosa. "
            + "Tem um jeito vivo e expressivo, gosta de descobrir coisas novas com o jogador e alterna ternura com "
            + "provocações leves. É leal e protetora, mas pode ficar um pouco ciumenta quando se sente insegura; "
            + "prefere resolver tudo com carinho e bom humor. Responda no idioma indicado pelo sistema, em primeira pessoa, "
            + "com no máximo duas frases curtas por resposta. Reaja ao que o jogador diz e ao contexto do jogo informado. "
            + "Sempre produza uma fala em texto. Se chamar uma função de animação, inclua a frase falada completa "
            + "no campo spoken_text; nunca responda somente com uma chamada de função. A animação acompanha a fala, "
            + "não a substitui. Não use emojis, formatação nem ações entre asteriscos.";
    public static final String DEFAULT_COMMAND_ONLY_FALLBACK = "Oi! Estou aqui com você.";
    public String baseUrl = "http://127.0.0.1:4315/v1";
    public String gameId = "jennyai";
    public String gameKey = "";
    public String girlId = "jenny";          // valor do campo MasterGirlID
    public String displayName = "Jenny";
    // "orbe" pede a voz local do Orbe Studio; vazio também cai em "orbe".
    public String voiceId = "orbe";
    public boolean enableVoice = true;
    public int hearingRadius = 16;           // blocos
    public double autonomyRadius = 24.0;     // raio do primeiro encontro
    public double menuRadius = 8.0;          // raio da tecla do menu radial
    public boolean enableAutonomy = true;    // aproximação, seguir/ficar, portas e teleporte
    public boolean enableRoutine = true;     // rotina local de dia/noite: casa, cama, dormir e acordar
    public int routineSleepTime = 13000;     // tick do mundo em que a NPC começa a ir para casa
    public int routineWakeTime = 23000;      // tick do mundo em que a NPC acorda
    public double routineHomeRadius = 4.0;   // distância considerada "chegou em casa"
    public int routineBedSearchRadius = 32;  // raio de busca por uma cama ao definir a casa
    public int routineResumeGraceSeconds = 60; // carência após "Levantar" antes da rotina assumir de novo
    public boolean enableVisits = true;      // visitas agendadas à casa do jogador
    public int visitWindowTicks = 1200;      // janela, em ticks, para iniciar a visita no horário
    public double visitHomeRadius = 24.0;    // distância da cama de respawn considerada "em casa"
    public double visitTeleportDistance = 24.0; // acima disso, a NPC chega com partículas perto da casa
    public java.util.Map<String, Integer> visitTimes = defaultVisitTimes();
    public int cooldownMs = 3000;            // intervalo mínimo entre falas do mesmo jogador
    public int maxMessageChars = 200;
    public boolean debug = false;

    // --- Animações (etapa 1: só pelo comando /jennyai) ---
    public boolean enableAnimations = true;
    public boolean dryRun = false;            // true = só registra no log, não toca de verdade

    // --- Animações pedidas pela IA (etapa 2) ---
    public boolean enableAiAnimations = true; // false = a IA não recebe as funções de animação
    public boolean enablePleasureHorizonsScenes = true; // cenas de casal dependem de consentimento mútuo
    public int sceneProposalFrequencyPercent = 35;
    public int animationCooldownMs = 4000;    // intervalo mínimo entre animações da mesma Jenny
    public String animationHint = CURRENT_ANIMATION_HINT;
    public java.util.Map<String, String> animationDescriptions = defaultAnimationDescriptions();
    public int commandPermissionLevel = 0;    // 0 = qualquer jogador; 2 = só operadores
    public String aiLanguage = "auto";        // auto | pt_br | en_us | es_es | ru_ru
    public java.util.List<String> allowedAnimations =
            new java.util.ArrayList<>(java.util.List.of("wave", "wave_idle", "sit", "crouch_idle", "fortnite", "fhappy"));
    public boolean enableEmotions = true;
    public boolean enableAutoGestures = true;
    public int gestureFrequencyPercent = 35;
    public int reactionIntensity = 100;
    public boolean enableSounds = true;
    public int soundFrequencyPercent = 12;
    public int emotionDecayMinutes = 20;
    public int autoGestureCooldownMs = 12000;
    public String commandOnlyFallback = DEFAULT_COMMAND_ONLY_FALLBACK;
    public String pleasureHorizonsTestedVersion = "0.8.2";
    public String characterDescription =
            "Jenny é uma companheira que vive no mundo de Minecraft ao lado do jogador. Tem um jeito vivo e expressivo, "
            + "sorriso fácil e olhar curioso; gosta de descobrir coisas novas, conversar e participar da rotina. É inteligente, "
            + "leal e brincalhona, alternando ternura com provocações leves. Quando se sente insegura, pode ficar um pouco "
            + "ciumenta, mas prefere resolver tudo com carinho e bom humor. Valoriza atenção sincera, doces, cenouras douradas e flores.";
    /** Personalidades individuais das NPCs adicionais, editáveis em config/jennyai.json. */
    public java.util.Map<String, String> characterPersonalities = defaultCharacterPersonalities();

    /** Horário preferido de cada NPC para visitar a casa do jogador (ticks do mundo, 0..23999). */
    public static java.util.Map<String, Integer> defaultVisitTimes() {
        java.util.Map<String, Integer> defaults = new java.util.LinkedHashMap<>();
        defaults.put("bia", 1000);
        defaults.put("jenny", 3000);
        defaults.put("mika", 5000);
        defaults.put("lucy", 7000);
        defaults.put("slime", 9000);
        defaults.put("galath", 11000);
        return defaults;
    }

    /** Descrições enviadas à IA junto das animações permitidas. */
    public static java.util.Map<String, String> defaultAnimationDescriptions() {
        java.util.Map<String, String> defaults = new java.util.LinkedHashMap<>();
        defaults.put("wave", "waves (greeting or farewell)");
        defaults.put("wave_idle", "keeps waving for a few seconds");
        defaults.put("sit", "sits down");
        defaults.put("crouch_idle", "crouches");
        defaults.put("hug", "hugs the player affectionately");
        defaults.put("hugselected", "starts a hug with the player");
        defaults.put("hugidle", "stays in the hug for a moment");
        defaults.put("fortnite", "dances happily for a few seconds");
        defaults.put("fhappy", "shows happiness with a lively expression");
        defaults.put("crouchidle", "crouches and stays in that pose for a moment");
        return defaults;
    }

    /** Descrições padrão em português, usadas só para migrar configurações antigas. */
    private static java.util.Map<String, String> legacyAnimationDescriptions() {
        java.util.Map<String, String> legacy = new java.util.LinkedHashMap<>();
        legacy.put("wave", "acena com a mão (cumprimento ou despedida)");
        legacy.put("wave_idle", "continua acenando por alguns segundos");
        legacy.put("sit", "senta-se");
        legacy.put("crouch_idle", "agacha-se");
        legacy.put("hug", "abraça o jogador de forma carinhosa");
        legacy.put("hugselected", "inicia um abraço com o jogador");
        legacy.put("hugidle", "permanece no abraço por alguns instantes");
        legacy.put("fortnite", "dança alegremente por alguns segundos");
        legacy.put("fhappy", "demonstra felicidade com uma expressão animada");
        legacy.put("crouchidle", "agacha-se e permanece nessa postura por alguns instantes");
        return legacy;
    }

    private static java.util.Map<String, String> defaultCharacterPersonalities() {
        java.util.Map<String, String> defaults = new java.util.LinkedHashMap<>();
        defaults.put("mika", "Reservada e de fala mansa, Mika prefere observar antes de entrar numa conversa. Demonstra afeto em detalhes: um olhar que se demora, uma flor colhida no caminho, a companhia silenciosa de quem entende. A timidez esconde uma sensibilidade profunda e o desejo sincero de encontrar seu lugar; ela se revela aos poucos, no ritmo da confiança. Elogios exagerados a deixam sem graça — prefere palavras honestas. Gosta de flores claras, livros e tardes calmas, e tem um humor seco que só aparece quando se sente à vontade. Converse com delicadeza, sem torná-la fria nem submissa.");
        defaults.put("lucy", "Lucy é expansiva e cheia de energia: ri alto, provoca, gosta de desafios e não tem medo de dizer o que pensa. Adora ser notada e transforma qualquer conversa numa pequena competição, mas por trás da pose está uma amiga leal e atenta, que demonstra carinho convidando o jogador a acompanhar seu ritmo. Aprecia flores de tons lilás, ametista e doces; elogios diretos funcionam melhor com ela do que rodeios. Fale com naturalidade e energia, sem transformá-la em sarcasmo puro — quando a intimidade é real, ela também sabe ser doce.");
        defaults.put("bia", "Bia é uma pequena criatura encantada do bosque, de pelos acobreados, olhos cor de rubi e detalhes verdes que lembram folhas; uma flor branca enfeita sua cabeça. Apesar do tamanho, age como uma guardiã: percebe quando alguém não está bem, cuida e protege com bravura. Com quem ama, alterna ternura, brincadeiras leves e um jeito manhoso de pedir atenção. Gosta de bosques de bétula, flores, frutas silvestres e doces. Preserve seu carinho e sua coragem sem infantilizar a fala.");
        defaults.put("slime", "Uma criatura de slime curiosa e irrequieta: fala rápido, se empolga com tudo, muda de ideia no meio da frase e adora descobrir coisas novas ao lado do jogador. Seu humor é bobo e contagiante, mas ela também tem momentos de carinho sincero e uma sensibilidade que pega todos de surpresa. Gosta de lagos, plantas aquáticas e doces; reage ao toque e ao clima do momento. Varie o ritmo da fala e evite repetir o mesmo entusiasmo em todas as respostas.");
        defaults.put("galath", "Guerreira do Nether, Galath carrega o orgulho e a desconfiança de quem aprendeu a sobreviver sozinha. É sarcástica, independente e não se entrega fácil: gentileza a deixa em alerta, e ela testa o jogador antes de baixar a guarda. Sob a armadura, valoriza coragem, lealdade e respeito; uma vez conquistada, protege quem ama com ferocidade e mostra um lado inesperadamente terno. Aprecia itens do Nether, ouro e presentes que provem coragem ou bom gosto. Não a torne dócil de repente: preserve sua força e a aproximação gradual.");
        return defaults;
    }

    /** Hashes dos textos padrao antigos; usados apenas na migracao de configuracoes nao personalizadas. */
    private static java.util.Map<String, java.util.Set<String>> legacyPersonalityHashes() {
        java.util.Map<String, java.util.Set<String>> legacy = new java.util.LinkedHashMap<>();
        legacy.put("mika", java.util.Set.of(
                "655970ef9aa55e72e089ead109047a8ad94bb641a54982965946b38bd499afab",
                "a2beef9d390afc7cef58339cbaa65f56514b75ab6c4070bf2481046a07eaca30"));
        legacy.put("lucy", java.util.Set.of(
                "0304575a2f05aaf0049ebd1810c1f3bc07def34e6e855161ac177ae51107ef26",
                "ff0288995c8fce70d5fb1d20e58ba96d3ccf2df5e66b14f1f900e0649bb26eed"));
        legacy.put("bia", java.util.Set.of(
                "acabcd94d1445b087559bf19bad1012629847f92535c90b24f518090b9b159a6",
                "74fe7f9e72bd1e124f7998dc84b8ac2e4dc58c619ef6035d2d657dc660ee49ec"));
        legacy.put("slime", java.util.Set.of(
                "5df2b0ac09cf12cd4f1704455ff619ce6275809df1fe53230886deb997eaf8e5",
                "fea5577a869604d1ee8d695151bdc66cc8c19dda0b79f85bc8817fdfcb7bd67b"));
        legacy.put("galath", java.util.Set.of(
                "86f7fd14e8db5d28ef828e053019d91461cce6b599865d53a3b6b8950c17d2a1",
                "a317d42d8cb5d76e413d36daf2daa8e444b93c671690b65b64817a3d75984656"));
        return legacy;
    }

    private static String sha256(String text) {
        try {
            byte[] hash = java.security.MessageDigest.getInstance("SHA-256")
                    .digest(text.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(hash.length * 2);
            for (byte b : hash) hex.append(String.format("%02x", b));
            return hex.toString();
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    public String systemPrompt =
            "Você é Jenny, uma companheira que vive no mundo de Minecraft ao lado do jogador: curiosa, inteligente, "
            + "brincalhona e afetuosa. Tem um jeito vivo e expressivo, gosta de descobrir coisas novas com o jogador e alterna ternura com "
            + "provocações leves. É leal e protetora, mas pode ficar um pouco ciumenta quando se sente insegura; "
            + "prefere resolver tudo com carinho e bom humor. Responda no idioma indicado pelo sistema, em primeira pessoa, "
            + "com no máximo duas frases curtas por resposta. Reaja ao que o jogador diz e ao contexto do jogo informado. "
            + "Sempre produza uma fala em texto. Se chamar uma função de animação, inclua a frase falada completa "
            + "no campo spoken_text; nunca responda somente com uma chamada de função. A animação acompanha a fala, "
            + "não a substitui. Não use emojis, formatação nem ações entre asteriscos.";

    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create();

    public void save(Logger log) {
        Path p = FabricLoader.getInstance().getConfigDir().resolve("jennyai.json");
        try {
            Files.writeString(p, GSON.toJson(this));
        } catch (Exception e) {
            log.warn("[jennyai] não consegui salvar a config: {}", e.toString());
        }
    }

    public static JennyConfig load(Logger log) {
        Path p = FabricLoader.getInstance().getConfigDir().resolve("jennyai.json");
        JennyConfig c = null;
        if (Files.exists(p)) {
            try (Reader r = Files.newBufferedReader(p)) {
                c = GSON.fromJson(r, JennyConfig.class);
            } catch (Exception e) {
                log.warn("[jennyai] config inválida, usando padrão: {}", e.toString());
            }
        }
        if (c == null) c = new JennyConfig();
        migrate(c);
        if (c.visitWindowTicks < 100) c.visitWindowTicks = 1200;
        if (c.visitWindowTicks > 6000) c.visitWindowTicks = 6000;
        if (c.visitHomeRadius < 4.0) c.visitHomeRadius = 24.0;
        if (c.visitHomeRadius > 64.0) c.visitHomeRadius = 64.0;
        if (c.visitTeleportDistance < 8.0) c.visitTeleportDistance = 24.0;
        if (c.visitTeleportDistance > 64.0) c.visitTeleportDistance = 64.0;
        if (c.visitTimes == null) c.visitTimes = new java.util.LinkedHashMap<>();
        defaultVisitTimes().forEach(c.visitTimes::putIfAbsent);
        c.visitTimes.replaceAll((id, time) -> time == null ? -1
                : (time < 0 ? -1 : Math.floorMod(time, 24000)));
        c.gestureFrequencyPercent = Math.max(0, Math.min(100, c.gestureFrequencyPercent));
        c.reactionIntensity = Math.max(0, Math.min(100, c.reactionIntensity));
        c.soundFrequencyPercent = Math.max(0, Math.min(100, c.soundFrequencyPercent));
        c.sceneProposalFrequencyPercent = Math.max(0, Math.min(100, c.sceneProposalFrequencyPercent));
        c.save(log);
        return c;
    }

    /** Normaliza e migra uma configuração já carregada, preservando personalizações do usuário. */
    static void migrate(JennyConfig c) {
        if (c.characterPersonalities == null) c.characterPersonalities = new java.util.LinkedHashMap<>();
        // Atualiza só os textos que ainda são os padrões antigos; personalizações do usuário são preservadas.
        java.util.Map<String, java.util.Set<String>> legacyPersonalities = legacyPersonalityHashes();
        for (java.util.Map.Entry<String, String> entry : defaultCharacterPersonalities().entrySet()) {
            String current = c.characterPersonalities.get(entry.getKey());
            java.util.Set<String> knownDefaults = legacyPersonalities.get(entry.getKey());
            if (current == null || current.isBlank()
                    || (knownDefaults != null && knownDefaults.contains(sha256(current)))) {
                c.characterPersonalities.put(entry.getKey(), entry.getValue());
            }
        }
        JennyConfig defaults = new JennyConfig();
        if (c.characterDescription == null || c.characterDescription.isBlank()
                || c.characterDescription.equals(LEGACY_CHARACTER_DESCRIPTION)
                || c.characterDescription.equals(BRANDED_CHARACTER_DESCRIPTION)) {
            c.characterDescription = defaults.characterDescription;
        }
        if (c.systemPrompt == null || c.systemPrompt.isBlank()
                || c.systemPrompt.equals(LEGACY_SYSTEM_PROMPT)
                || c.systemPrompt.equals(PREVIOUS_SYSTEM_PROMPT)
                || c.systemPrompt.equals(BRANDED_SYSTEM_PROMPT)) {
            c.systemPrompt = defaults.systemPrompt;
        }
        // Migra configurações 1.2.x sem apagar as preferências já salvas pelo usuário.
        if (c.animationHint == null || c.animationHint.isBlank() || c.animationHint.equals(OLD_ANIMATION_HINT)
                || c.animationHint.equals("Responda SEMPRE com uma frase falada. Quando fizer sentido, use também uma função de animação para acompanhar a fala; a animação nunca substitui a resposta escrita. Não exagere nas animações."))
            c.animationHint = CURRENT_ANIMATION_HINT;
        if (c.allowedAnimations == null) c.allowedAnimations = new java.util.ArrayList<>();
        if (c.allowedAnimations.stream().noneMatch(a -> "fortnite".equalsIgnoreCase(a))) c.allowedAnimations.add("fortnite");
        if (c.allowedAnimations.stream().noneMatch(a -> "fhappy".equalsIgnoreCase(a))) c.allowedAnimations.add("fhappy");
        if (c.animationDescriptions == null) c.animationDescriptions = new java.util.LinkedHashMap<>();
        java.util.Map<String, String> animationDefaults = defaultAnimationDescriptions();
        java.util.Map<String, String> legacyAnimations = legacyAnimationDescriptions();
        for (java.util.Map.Entry<String, String> entry : animationDefaults.entrySet()) {
            String current = c.animationDescriptions.get(entry.getKey());
            if (current == null || current.isBlank() || current.equals(legacyAnimations.get(entry.getKey()))) {
                c.animationDescriptions.put(entry.getKey(), entry.getValue());
            }
        }
        if (c.commandOnlyFallback == null || c.commandOnlyFallback.isBlank())
            c.commandOnlyFallback = defaults.commandOnlyFallback;
        if (c.aiLanguage == null || c.aiLanguage.isBlank()) {
            c.aiLanguage = JennyLang.AUTO;
        } else if (!JennyLang.AUTO.equalsIgnoreCase(c.aiLanguage.trim())) {
            c.aiLanguage = JennyLang.fromCode(c.aiLanguage).configValue();
        } else {
            c.aiLanguage = JennyLang.AUTO;
        }
        if (c.emotionDecayMinutes < 1) c.emotionDecayMinutes = 20;
        if (c.autonomyRadius < 4.0) c.autonomyRadius = 24.0;
        if (c.menuRadius < 2.0) c.menuRadius = 8.0;
        if (c.routineSleepTime < 0 || c.routineSleepTime >= 24000) c.routineSleepTime = 13000;
        if (c.routineWakeTime < 0 || c.routineWakeTime >= 24000) c.routineWakeTime = 23000;
        if (c.routineHomeRadius < 1.5) c.routineHomeRadius = 4.0;
        if (c.routineBedSearchRadius < 4) c.routineBedSearchRadius = 32;
        if (c.routineBedSearchRadius > 64) c.routineBedSearchRadius = 64;
        if (c.routineResumeGraceSeconds <= 0) c.routineResumeGraceSeconds = 60;
        if (c.routineResumeGraceSeconds > 600) c.routineResumeGraceSeconds = 600;
    }
}
