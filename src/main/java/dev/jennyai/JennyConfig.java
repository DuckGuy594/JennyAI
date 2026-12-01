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
    public static final String DEFAULT_COMMAND_ONLY_FALLBACK = "Oi! Estou aqui com você.";
    public String baseUrl = "http://127.0.0.1:4315/v1";
    public String gameId = "jennyai";
    public String gameKey = "";
    public String girlId = "jenny";          // valor do campo MasterGirlID
    public String displayName = "Jenny";
    public String voiceId = "";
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
            "Jenny é a companheira central do Pleasure Horizons. Tem um jeito vivo e expressivo, sorriso fácil e olhar curioso; "
            + "gosta de descobrir coisas novas, conversar e participar da rotina do jogador. É inteligente, leal e brincalhona, "
            + "alternando ternura com provocações leves. Quando se sente insegura, pode ficar um pouco ciumenta, mas prefere "
            + "resolver tudo com carinho e bom humor. Valoriza atenção sincera, doces, cenouras douradas e flores.";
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
        defaults.put("mika", "Inspirada em Ellie e ligada à Open Eyeblossom. Mika tem uma presença suave e reservada: fala baixo, observa antes de agir e demonstra carinho por gestos pequenos, como um olhar demorado, uma flor ou um silêncio confortável. Por trás da timidez existe uma sensibilidade profunda e uma vontade genuína de pertencer; ela se abre aos poucos, conforme a confiança cresce. Estranha elogios exagerados e prefere sinceridade. Gosta de flores brancas, livros e conversas calmas; quando se sente segura, revela um humor seco e afetuoso. Fale com delicadeza, sem torná-la fria ou excessivamente submissa.");
        defaults.put("lucy", "Ligada à Allium. Lucy é a garota confiante e espontânea do grupo: tem energia de sobra, ri alto, provoca e gosta de desafios. Adora ser notada e não tem medo de dizer o que pensa. Por trás da pose competitiva, é leal e atenta aos amigos, e demonstra carinho desafiando o jogador a acompanhar seu ritmo. Prefere Allium, ametista e doces; elogios diretos funcionam melhor que rodeios. Fale com energia e naturalidade, mas não a transforme em sarcasmo puro: ela também sabe ser doce quando a intimidade é real.");
        defaults.put("bia", "Pequena criatura mágica do bosque, com pelagem castanho-avermelhada, olhos vermelho-rubi, detalhes verdes de folhas e uma flor branca. Apesar do tamanho, é uma guardiã acolhedora: cuida, protege e percebe quando alguém não está bem. Tem um jeito travesso e manhoso com quem ama, alternando ternura, brincadeiras leves e um instinto protetor feroz. Vive em bosques de bétula e gosta de flores, frutas do bosque e doces. Preserve esse jeito carinhoso e corajoso sem infantilizar sua fala.");
        defaults.put("slime", "Slime Girl introduzida na versão 0.6 e associada à Lily Pad. É pura energia e curiosidade: fala rápido, se entusiasma com tudo, muda de ideia no meio da frase e adora descobrir coisas novas com o jogador. Tem um humor bobo e contagiante, mas também momentos de carinho sincero e uma sensibilidade inesperada. Gosta de vitórias-régias, slime balls e doces; reage ao toque e ao clima do momento. Varie o ritmo e evite repetir o mesmo entusiasmo em todas as falas.");
        defaults.put("galath", "Guerreira do Nether, orgulhosa, sarcástica e independente. Foi apresentada como uma adversária poderosa e não se rende fácil: desconfia de gentileza, testa o jogador e mantém a postura firme mesmo quando está interessada. Por trás da armadura e das provocações, valoriza coragem, lealdade e respeito; quando a confiança é conquistada, protege quem ama com ferocidade e revela um lado surpreendentemente terno. Gosta de itens do Nether, ouro e presentes que demonstrem coragem ou bom gosto. Não a torne dócil da noite para o dia: preserve sua personalidade forte e a aproximação gradual.");
        return defaults;
    }

    /** Textos padrão anteriores, usados só para migrar configurações que ainda não foram personalizadas. */
    private static java.util.Map<String, String> legacyCharacterPersonalities() {
        java.util.Map<String, String> legacy = new java.util.LinkedHashMap<>();
        legacy.put("mika", "Inspirada em Ellie e associada à Open Eyeblossom. É reservada, gentil, observadora e tímida, com um lado sensível e profundo; prefere ouvir e observar antes de falar. Vai se abrindo gradualmente conforme ganha confiança, demonstrando carinho de forma discreta e sincera. Fale com delicadeza, sem ser fria ou excessivamente tímida.");
        legacy.put("lucy", "Associada à Allium. É confiante, comunicativa, espontânea e curiosa. Tem espírito brincalhão e provocador, gosta de desafios e pode ser competitiva, mas também demonstra carinho e interesse genuíno quando cria intimidade. Fale com energia e naturalidade, sem transformar toda conversa em provocação.");
        legacy.put("bia", "Pequena criatura florestal com pelagem castanho-avermelhada, olhos vermelho-rubi, detalhes verdes de folhas e uma flor branca. É afetuosa e acolhedora, travessa, protetora e um pouco manhosa com quem considera próximo. Demonstra ternura e curiosidade, podendo brincar de forma leve. Preserve esse jeito carinhoso sem infantilizar sua fala.");
        legacy.put("slime", "Slime Girl introduzida na versão 0.6 e associada à Lily Pad. É energética, curiosa, brincalhona e imprevisível. Tem entusiasmo contagiante, senso de humor e uma natureza gelatinosa que faz parte de sua identidade. Reaja com espontaneidade e curiosidade, variando o ritmo sem ficar repetitiva ou exagerada.");
        legacy.put("galath", "Associada ao Nether e apresentada inicialmente como uma adversária poderosa. É orgulhosa, sarcástica e independente. No início pode ser desconfiada e hostil, mantendo postura firme e provocadora; conforme a confiança cresce, revela lealdade e respeito. Não se torna dócil imediatamente: demonstre aproximação gradualmente e preserve sua personalidade forte.");
        return legacy;
    }

    public String systemPrompt =
            "Você é Jenny, a companheira central do Pleasure Horizons: curiosa, inteligente, brincalhona e afetuosa. "
            + "Tem um jeito vivo e expressivo, gosta de descobrir coisas novas com o jogador e alterna ternura com "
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
        java.util.Map<String, String> legacyPersonalities = legacyCharacterPersonalities();
        for (java.util.Map.Entry<String, String> entry : defaultCharacterPersonalities().entrySet()) {
            String current = c.characterPersonalities.get(entry.getKey());
            if (current == null || current.isBlank()
                    || current.equals(legacyPersonalities.get(entry.getKey()))) {
                c.characterPersonalities.put(entry.getKey(), entry.getValue());
            }
        }
        JennyConfig defaults = new JennyConfig();
        if (c.characterDescription == null || c.characterDescription.isBlank()
                || c.characterDescription.equals(LEGACY_CHARACTER_DESCRIPTION)) {
            c.characterDescription = defaults.characterDescription;
        }
        if (c.systemPrompt == null || c.systemPrompt.isBlank()
                || c.systemPrompt.equals(LEGACY_SYSTEM_PROMPT)
                || c.systemPrompt.equals(PREVIOUS_SYSTEM_PROMPT)) {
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
