package dev.jennyai;

import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class JennyConfigMigrationTest {
    @Test
    void fillsMissingPersonalitiesAndAddsHappyAnimation() {
        JennyConfig config = new JennyConfig();
        config.characterPersonalities.clear();
        config.allowedAnimations = new ArrayList<>(List.of("wave"));
        config.routineResumeGraceSeconds = 0;

        JennyConfig.migrate(config);

        assertTrue(config.characterPersonalities.containsKey("mika"));
        assertTrue(config.characterPersonalities.containsKey("lucy"));
        assertTrue(config.characterPersonalities.containsKey("bia"));
        assertTrue(config.characterPersonalities.containsKey("slime"));
        assertTrue(config.characterPersonalities.containsKey("galath"));
        assertTrue(config.allowedAnimations.stream().anyMatch("fhappy"::equalsIgnoreCase));
        assertEquals(60, config.routineResumeGraceSeconds);
    }

    @Test
    void preservesCustomPersonalitiesAndPrompt() {
        JennyConfig config = new JennyConfig();
        config.characterPersonalities.put("mika", "Minha Mika personalizada.");
        config.characterPersonalities.put("lucy", "Minha Lucy personalizada.");
        config.systemPrompt = "Meu prompt personalizado.";
        config.characterDescription = "Minha descrição personalizada da Jenny.";

        JennyConfig.migrate(config);

        assertEquals("Minha Mika personalizada.", config.characterPersonalities.get("mika"));
        assertEquals("Minha Lucy personalizada.", config.characterPersonalities.get("lucy"));
        assertEquals("Meu prompt personalizado.", config.systemPrompt);
        assertEquals("Minha descrição personalizada da Jenny.", config.characterDescription);
    }

    @Test
    void replacesKnownLegacyDefaultPersonalityByHash() {
        JennyConfig config = new JennyConfig();
        config.characterPersonalities.put("lucy",
                "Associada à Allium. É confiante, comunicativa, espontânea e curiosa. Tem espírito brincalhão e provocador, gosta de desafios e pode ser competitiva, mas também demonstra carinho e interesse genuíno quando cria intimidade. Fale com energia e naturalidade, sem transformar toda conversa em provocação.");

        JennyConfig.migrate(config);

        assertFalse(config.characterPersonalities.get("lucy").contains("Allium"));
        assertTrue(config.characterPersonalities.get("lucy").contains("Lucy"));
    }

    @Test
    void replacesLegacyDescriptionWithTheDeeperOne() {
        JennyConfig config = new JennyConfig();
        config.characterDescription =
                "Jenny é simpática, curiosa e brincalhona. Vive em um mundo de Minecraft ao lado do jogador.";

        JennyConfig.migrate(config);

        assertNotEquals("Jenny é simpática, curiosa e brincalhona. Vive em um mundo de Minecraft ao lado do jogador.",
                config.characterDescription);
        assertTrue(config.characterDescription.contains("Minecraft"));
        assertFalse(config.characterDescription.contains("Pleasure Horizons"));
        assertFalse(config.characterDescription.isBlank());
    }

    @Test
    void defaultPersonalitiesAreOriginalAndFreeOfPleasureHorizonsLore() {
        JennyConfig config = new JennyConfig();

        for (String text : config.characterPersonalities.values()) {
            assertFalse(text.contains("Ellie"));
            assertFalse(text.contains("Eyeblossom"));
            assertFalse(text.contains("Allium"));
            assertFalse(text.contains("Lily Pad"));
            assertFalse(text.contains("Slime Girl"));
            assertFalse(text.contains("versão 0.6"));
        }
        assertFalse(config.systemPrompt.contains("Pleasure Horizons"));
        assertFalse(config.characterDescription.contains("Pleasure Horizons"));
    }
}
