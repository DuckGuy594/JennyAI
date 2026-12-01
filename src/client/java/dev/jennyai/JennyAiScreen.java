package dev.jennyai;

import net.fabricmc.fabric.api.client.networking.v1.ClientPlayNetworking;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import net.minecraft.util.FormattedCharSequence;

import java.util.ArrayList;
import java.util.List;

/** Painel do cliente; os valores efetivos vêm sempre do servidor. */
public final class JennyAiScreen extends Screen {
    private enum Tab { BEHAVIOR, VOICE, ANIMATIONS }
    private enum BehaviorTab { REACTIONS, SOUND_INVITES }

    private static JennySettingsSnapshotPayload latestSnapshot;
    private JennySettingsSnapshotPayload snapshot;
    private Tab tab = Tab.BEHAVIOR;
    private BehaviorTab selectedBehaviorTab = BehaviorTab.REACTIONS;
    private Button behaviorTab;
    private Button voiceTab;
    private Button animationTab;
    private Button reactionsSubTab;
    private Button soundInvitesSubTab;
    private Button emotionsButton;
    private Button gesturesButton;
    private Button soundsButton;
    private Button aiAnimationsButton;
    private Button animationsButton;
    private Button voiceButton;
    private Button languageButton;
    private Button gestureFrequencyLabel;
    private Button soundFrequencyLabel;
    private Button reactionIntensityLabel;
    private Button sceneInitiativeLabel;
    private final List<Button> settingControls = new ArrayList<>();
    private final List<Button> behaviorControls = new ArrayList<>();
    private final List<Button> reactionControls = new ArrayList<>();
    private final List<Button> soundInviteControls = new ArrayList<>();
    private final List<Button> voiceControls = new ArrayList<>();
    private final List<Button> animationControls = new ArrayList<>();

    public JennyAiScreen() {
        super(Component.translatable("screen.jennyai.title"));
        this.snapshot = latestSnapshot;
    }

    public static void receiveSnapshot(JennySettingsSnapshotPayload payload) {
        latestSnapshot = payload;
        Minecraft client = Minecraft.getInstance();
        if (client.screen instanceof JennyAiScreen screen) {
            screen.snapshot = payload;
            screen.refreshLabels();
        }
    }

    @Override
    protected void init() {
        snapshot = null;
        latestSnapshot = null;
        settingControls.clear();
        behaviorControls.clear();
        reactionControls.clear();
        soundInviteControls.clear();
        voiceControls.clear();
        animationControls.clear();
        int centerX = this.width / 2;
        int panelTop = Math.max(12, (this.height - 350) / 2);
        int navX = centerX - 184;
        int navWidth = 106;
        int contentX = centerX - 64;
        int contentWidth = 242;
        int subTabWidth = (contentWidth - 6) / 2;
        int controlsTop = panelTop + 116;
        int contentTop = panelTop + 96;

        behaviorTab = addTab(navX, panelTop + 54, navWidth, "screen.jennyai.tab.behavior", Tab.BEHAVIOR);
        voiceTab = addTab(navX, panelTop + 82, navWidth, "screen.jennyai.tab.voice", Tab.VOICE);
        animationTab = addTab(navX, panelTop + 110, navWidth, "screen.jennyai.tab.animations", Tab.ANIMATIONS);

        reactionsSubTab = addBehaviorTab(contentX, panelTop + 82, subTabWidth,
                "screen.jennyai.behavior_tab.reactions", BehaviorTab.REACTIONS);
        soundInvitesSubTab = addBehaviorTab(contentX + subTabWidth + 6, panelTop + 82, subTabWidth,
                "screen.jennyai.behavior_tab.sound_invites", BehaviorTab.SOUND_INVITES);

        int toggleWidth = (contentWidth - 8) / 2;
        emotionsButton = addToggle(contentX, controlsTop, toggleWidth, "emotions", reactionControls);
        gesturesButton = addToggle(contentX + toggleWidth + 8, controlsTop, toggleWidth,
                "auto_gestures", reactionControls);
        gestureFrequencyLabel = addStepper(contentX, controlsTop + 36, contentWidth, "gesture_frequency", reactionControls);
        reactionIntensityLabel = addStepper(contentX, controlsTop + 64, contentWidth, "reaction_intensity", reactionControls);

        soundsButton = addToggle(contentX, controlsTop, contentWidth, "sounds", soundInviteControls);
        soundFrequencyLabel = addStepper(contentX, controlsTop + 36, contentWidth, "sound_frequency", soundInviteControls);
        sceneInitiativeLabel = addStepper(contentX, controlsTop + 64, contentWidth, "scene_initiative", soundInviteControls);

        voiceButton = addToggle(contentX, contentTop, contentWidth, "voice", voiceControls);
        languageButton = addLanguageButton(contentX, contentTop + 26, contentWidth);
        aiAnimationsButton = addToggle(contentX, contentTop, contentWidth, "ai_animations", animationControls);
        animationsButton = addToggle(contentX, contentTop + 26, contentWidth, "animations", animationControls);

        this.addRenderableWidget(Button.builder(Component.translatable("gui.jennyai.close"), button -> this.onClose())
                .bounds(centerX - 142, this.height - 30, 128, 20).build());
        this.addRenderableWidget(Button.builder(Component.translatable("screen.jennyai.relationship.open"),
                        button -> Minecraft.getInstance().setScreen(new JennyRelationshipScreen(this)))
                .bounds(centerX + 14, this.height - 30, 128, 20).build());

        refreshTabVisibility();
        if (Minecraft.getInstance().getConnection() != null) {
            if (ClientPlayNetworking.canSend(JennySettingsPayload.TYPE))
                ClientPlayNetworking.send(new JennySettingsPayload("get", 0));
            if (ClientPlayNetworking.canSend(JennyLanguagePayload.TYPE))
                ClientPlayNetworking.send(new JennyLanguagePayload(Minecraft.getInstance().options.languageCode));
        }
    }

    private Button addLanguageButton(int x, int y, int width) {
        Button control = this.addRenderableWidget(Button.builder(languageText(), button -> {
                    int next = (currentLanguageIndex() + 1) % 5;
                    sendValue("ai_language", next);
                })
                .bounds(x, y, width, 20).build());
        control.active = snapshot != null;
        settingControls.add(control);
        voiceControls.add(control);
        return control;
    }

    private int currentLanguageIndex() {
        return snapshot == null ? 0 : snapshot.aiLanguageIndex();
    }

    private Component languageText() {
        int index = currentLanguageIndex();
        String key = index == 0 ? "screen.jennyai.ai_language.auto"
                : "screen.jennyai.ai_language." + JennyLang.fromIndex(index).configValue();
        return Component.translatable("screen.jennyai.toggle",
                Component.translatable("screen.jennyai.setting.ai_language"),
                Component.translatable(key));
    }

    private Button addTab(int x, int y, int width, String key, Tab target) {
        return this.addRenderableWidget(Button.builder(tabText(key, target), button -> {
            tab = target;
            refreshTabVisibility();
        }).bounds(x, y, width, 22).build());
    }

    private Button addBehaviorTab(int x, int y, int width, String key, BehaviorTab target) {
        return this.addRenderableWidget(Button.builder(behaviorTabText(key, target), button -> {
            selectedBehaviorTab = target;
            refreshTabVisibility();
        }).bounds(x, y, width, 22).build());
    }

    private Button addToggle(int x, int y, int width, String key, List<Button> group) {
        Button control = this.addRenderableWidget(Button.builder(toggleText(key), button ->
                        sendValue(key, currentToggle(key) ? 0 : 1))
                .bounds(x, y, width, 20).build());
        control.active = snapshot != null;
        settingControls.add(control);
        group.add(control);
        return control;
    }

    private Button addStepper(int x, int y, int width, String key, List<Button> group) {
        int controlWidth = 24;
        int gap = 4;
        int labelWidth = width - controlWidth * 2 - gap * 2;
        Button minus = this.addRenderableWidget(Button.builder(Component.literal("−"), button ->
                        sendValue(key, currentStepValue(key) - 5))
                .bounds(x, y, controlWidth, 20).build());
        Button label = this.addRenderableWidget(Button.builder(stepperText(key), button -> {})
                .bounds(x + controlWidth + gap, y, labelWidth, 20).build());
        Button plus = this.addRenderableWidget(Button.builder(Component.literal("+"), button ->
                        sendValue(key, currentStepValue(key) + 5))
                .bounds(x + width - controlWidth, y, controlWidth, 20).build());
        minus.active = snapshot != null;
        label.active = true;
        plus.active = snapshot != null;
        settingControls.add(minus);
        settingControls.add(plus);
        group.add(minus);
        group.add(label);
        group.add(plus);
        return label;
    }

    private void sendValue(String setting, int value) {
        if (ClientPlayNetworking.canSend(JennySettingsPayload.TYPE))
            ClientPlayNetworking.send(new JennySettingsPayload(setting, value));
    }

    private boolean currentToggle(String key) {
        if (snapshot == null) return false;
        return switch (key) {
            case "emotions" -> snapshot.enableEmotions();
            case "auto_gestures" -> snapshot.enableAutoGestures();
            case "sounds" -> snapshot.enableSounds();
            case "ai_animations" -> snapshot.enableAiAnimations();
            case "animations" -> snapshot.enableAnimations();
            case "voice" -> snapshot.enableVoice();
            default -> false;
        };
    }

    private int currentStepValue(String key) {
        if (snapshot == null) return 0;
        return switch (key) {
            case "gesture_frequency" -> snapshot.gestureFrequencyPercent();
            case "sound_frequency" -> snapshot.soundFrequencyPercent();
            case "reaction_intensity" -> snapshot.reactionIntensity();
            case "scene_initiative" -> snapshot.sceneProposalFrequencyPercent();
            default -> 0;
        };
    }

    private Component toggleText(String key) {
        return Component.translatable("screen.jennyai.toggle",
                Component.translatable("screen.jennyai.setting." + key),
                Component.translatable(currentToggle(key) ? "options.on" : "options.off"));
    }

    private Component stepperText(String key) {
        return Component.translatable("screen.jennyai.stepper",
                Component.translatable("screen.jennyai.setting." + key), currentStepValue(key));
    }

    private void refreshLabels() {
        if (snapshot == null) return;
        if (emotionsButton != null) emotionsButton.setMessage(toggleText("emotions"));
        if (gesturesButton != null) gesturesButton.setMessage(toggleText("auto_gestures"));
        if (soundsButton != null) soundsButton.setMessage(toggleText("sounds"));
        if (aiAnimationsButton != null) aiAnimationsButton.setMessage(toggleText("ai_animations"));
        if (animationsButton != null) animationsButton.setMessage(toggleText("animations"));
        if (voiceButton != null) voiceButton.setMessage(toggleText("voice"));
        if (languageButton != null) languageButton.setMessage(languageText());
        if (gestureFrequencyLabel != null) gestureFrequencyLabel.setMessage(stepperText("gesture_frequency"));
        if (soundFrequencyLabel != null) soundFrequencyLabel.setMessage(stepperText("sound_frequency"));
        if (reactionIntensityLabel != null) reactionIntensityLabel.setMessage(stepperText("reaction_intensity"));
        if (sceneInitiativeLabel != null) sceneInitiativeLabel.setMessage(stepperText("scene_initiative"));
        boolean canChangeSettings = snapshot.canEdit();
        settingControls.forEach(button -> button.active = canChangeSettings);
    }

    private void refreshTabVisibility() {
        behaviorControls.forEach(button -> button.visible = tab == Tab.BEHAVIOR);
        reactionControls.forEach(button -> button.visible = tab == Tab.BEHAVIOR && selectedBehaviorTab == BehaviorTab.REACTIONS);
        soundInviteControls.forEach(button -> button.visible = tab == Tab.BEHAVIOR && selectedBehaviorTab == BehaviorTab.SOUND_INVITES);
        voiceControls.forEach(button -> button.visible = tab == Tab.VOICE);
        animationControls.forEach(button -> button.visible = tab == Tab.ANIMATIONS);
        if (behaviorTab != null) {
            behaviorTab.active = true;
            behaviorTab.setMessage(tabText("screen.jennyai.tab.behavior", Tab.BEHAVIOR));
        }
        if (voiceTab != null) {
            voiceTab.active = true;
            voiceTab.setMessage(tabText("screen.jennyai.tab.voice", Tab.VOICE));
        }
        if (animationTab != null) {
            animationTab.active = true;
            animationTab.setMessage(tabText("screen.jennyai.tab.animations", Tab.ANIMATIONS));
        }
        if (reactionsSubTab != null) {
            reactionsSubTab.visible = tab == Tab.BEHAVIOR;
            reactionsSubTab.active = true;
            reactionsSubTab.setMessage(behaviorTabText("screen.jennyai.behavior_tab.reactions", BehaviorTab.REACTIONS));
        }
        if (soundInvitesSubTab != null) {
            soundInvitesSubTab.visible = tab == Tab.BEHAVIOR;
            soundInvitesSubTab.active = true;
            soundInvitesSubTab.setMessage(behaviorTabText("screen.jennyai.behavior_tab.sound_invites", BehaviorTab.SOUND_INVITES));
        }
    }

    private Component behaviorTabText(String key, BehaviorTab target) {
        int color = selectedBehaviorTab == target ? 0xFFFF75DF : 0xFFE8EDFF;
        return Component.translatable(key).withStyle(style -> style.withColor(color));
    }

    private Component tabText(String key, Tab target) {
        int color = tab == target ? 0xFFFF75DF : 0xFFE8EDFF;
        return Component.translatable(key).withStyle(style -> style.withColor(color));
    }

    @Override
    public void render(GuiGraphics graphics, int mouseX, int mouseY, float delta) {
        this.renderBackground(graphics, mouseX, mouseY, delta);
        int centerX = this.width / 2;
        int panelTop = Math.max(12, (this.height - 350) / 2);
        int panelBottom = this.height - 40;
        graphics.fill(centerX - 198, panelTop, centerX + 198, panelBottom, 0xEC10131D);
        graphics.fill(centerX - 198, panelTop, centerX + 198, panelTop + 2, 0xFFB34CFF);
        graphics.fill(centerX - 72, panelTop + 48, centerX - 71, panelBottom - 48, 0xFF46304F);
        super.render(graphics, mouseX, mouseY, delta);

        drawCentered(graphics, this.title, centerX, panelTop + 12, 0xFFF2FAFF);
        drawCentered(graphics, Component.translatable("screen.jennyai.subtitle"), centerX, panelTop + 31, 0xFFBFC8DC);
        String sectionKey = switch (tab) {
            case BEHAVIOR -> "screen.jennyai.section.behavior";
            case VOICE -> "screen.jennyai.section.voice";
            case ANIMATIONS -> "screen.jennyai.section.animations";
        };
        int contentCenter = centerX + 57;
        drawCentered(graphics, Component.translatable(sectionKey), contentCenter, panelTop + 59, 0xFFFF8AF2);

        String hintKey = switch (tab) {
            case BEHAVIOR -> selectedBehaviorTab == BehaviorTab.SOUND_INVITES
                    ? "screen.jennyai.scene_initiative.hint" : null;
            case VOICE -> "screen.jennyai.voice.hint";
            case ANIMATIONS -> "screen.jennyai.animations.hint";
        };
        if (hintKey != null) {
            var hintLines = this.font.split(Component.translatable(hintKey), 236);
            int hintY = switch (tab) {
                case BEHAVIOR -> panelTop + 202;
                case VOICE -> panelTop + 148;
                case ANIMATIONS -> panelTop + 150;
            };
            for (int i = 0; i < Math.min(2, hintLines.size()); i++)
                drawCentered(graphics, hintLines.get(i), contentCenter, hintY + i * 10, 0xFFBFC8DC);
        }
        if (snapshot == null) {
            drawCentered(graphics, Component.translatable("screen.jennyai.waiting"), centerX, panelBottom - 24, 0xFFE8EDFF);
        } else {
            String status = snapshot.pleasureHorizonsVersion() + " | " + snapshot.adapterStatus();
            var statusLines = this.font.split(Component.literal(status), 236);
            if (!statusLines.isEmpty())
                drawCentered(graphics, statusLines.get(0), contentCenter, panelBottom - 34, 0xFFCDD4E7);
            if (!snapshot.notice().isBlank()) {
                var noticeLines = this.font.split(Component.literal(snapshot.notice()), 236);
                if (!noticeLines.isEmpty()) drawCentered(graphics, noticeLines.get(0), contentCenter, panelBottom - 18, 0xFFFFD879);
            }
        }
        if (voiceButton != null && voiceButton.visible && voiceButton.isMouseOver(mouseX, mouseY))
            graphics.renderTooltip(this.font, Component.translatable("screen.jennyai.voice.tts_tooltip"),
                    mouseX, mouseY);
        if (languageButton != null && languageButton.visible && languageButton.isMouseOver(mouseX, mouseY))
            graphics.renderTooltip(this.font, Component.translatable("screen.jennyai.ai_language.tooltip"),
                    mouseX, mouseY);
    }

    private void drawCentered(GuiGraphics graphics, Component text, int centerX, int y, int color) {
        drawCentered(graphics, text.getVisualOrderText(), centerX, y, color);
    }

    private void drawCentered(GuiGraphics graphics, FormattedCharSequence text, int centerX, int y, int color) {
        graphics.drawString(this.font, text, centerX - this.font.width(text) / 2, y, color, false);
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }
}
