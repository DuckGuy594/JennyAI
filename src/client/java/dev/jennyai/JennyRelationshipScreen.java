package dev.jennyai;

import net.fabricmc.fabric.api.client.networking.v1.ClientPlayNetworking;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import net.minecraft.ChatFormatting;

import java.util.HashMap;
import java.util.Map;

/** Painel de relacionamento com uma seção e um progresso separados para cada personagem. */
public final class JennyRelationshipScreen extends Screen {
    private static final Map<String, JennyRelationshipSnapshotPayload> SNAPSHOTS = new HashMap<>();
    private final Screen parent;
    private String selectedId = "jenny";
    private JennyRelationshipSnapshotPayload snapshot;
    private Button proposeButton;
    private Button acceptButton;
    private Button declineButton;

    public JennyRelationshipScreen(Screen parent) {
        super(Component.translatable("screen.jennyai.relationship.title"));
        this.parent = parent;
        this.snapshot = SNAPSHOTS.get(selectedId);
    }

    public static void receiveSnapshot(JennyRelationshipSnapshotPayload payload) {
        SNAPSHOTS.put(payload.characterId(), payload);
        if (Minecraft.getInstance().screen instanceof JennyRelationshipScreen screen
                && screen.selectedId.equals(payload.characterId())) {
            screen.snapshot = payload;
            screen.refreshControls();
        }
    }

    @Override
    protected void init() {
        clearWidgets();
        int panelLeft = (this.width - 500) / 2;
        int panelTop = Math.max(12, (this.height - 330) / 2);
        int mainLeft = panelLeft + 124;

        int tabY = panelTop + 48;
        for (JennyCharacterCatalog.Definition character : JennyCharacterCatalog.all()) {
            boolean selected = character.id().equals(selectedId);
            Component tabLabel = Component.literal(character.displayName())
                    .withStyle(selected ? ChatFormatting.LIGHT_PURPLE : ChatFormatting.WHITE);
            this.addRenderableWidget(Button.builder(tabLabel, button -> {
                        selectedId = character.id();
                        snapshot = SNAPSHOTS.get(selectedId);
                        refreshControls();
                        send("get");
                    })
                    .bounds(panelLeft + 14, tabY, 98, 22).build());
            tabY += 26;
        }

        this.addRenderableWidget(Button.builder(Component.translatable("screen.jennyai.relationship.back"),
                        button -> Minecraft.getInstance().setScreen(parent))
                .bounds(this.width / 2 - 60, this.height - 30, 120, 20).build());
        proposeButton = this.addRenderableWidget(Button.builder(
                        Component.translatable("screen.jennyai.relationship.propose"), button -> send("propose"))
                .bounds(panelLeft + 366, panelTop + 258, 120, 20).build());
        acceptButton = this.addRenderableWidget(Button.builder(
                        Component.translatable("screen.jennyai.relationship.accept"), button -> send("accept"))
                .bounds(mainLeft + 94, panelTop + 270, 100, 20).build());
        declineButton = this.addRenderableWidget(Button.builder(
                        Component.translatable("screen.jennyai.relationship.decline"), button -> send("decline"))
                .bounds(mainLeft + 202, panelTop + 270, 100, 20).build());

        if (Minecraft.getInstance().getConnection() != null
                && ClientPlayNetworking.canSend(JennyRelationshipPayload.TYPE)) send("get");
        refreshControls();
    }

    private void send(String action) {
        if (ClientPlayNetworking.canSend(JennyRelationshipPayload.TYPE))
            ClientPlayNetworking.send(new JennyRelationshipPayload(selectedId, action));
    }

    private void refreshControls() {
        if (proposeButton == null) return;
        boolean loaded = snapshot != null && selectedId.equals(snapshot.characterId());
        proposeButton.active = loaded && snapshot.canPropose() && !snapshot.proposalPending();
        acceptButton.visible = loaded && snapshot.proposalPending();
        declineButton.visible = loaded && snapshot.proposalPending();
        proposeButton.visible = loaded && !snapshot.proposalPending();
    }

    @Override
    public void render(GuiGraphics graphics, int mouseX, int mouseY, float delta) {
        renderBackground(graphics, mouseX, mouseY, delta);
        int panelLeft = (this.width - 500) / 2;
        int panelTop = Math.max(12, (this.height - 330) / 2);
        int mainLeft = panelLeft + 124;
        int mainRight = panelLeft + 486;
        int mainCenter = (mainLeft + mainRight) / 2;
        int bottom = panelTop + 310;
        graphics.fill(panelLeft, panelTop, panelLeft + 500, bottom, 0xEC10111D);
        graphics.fillGradient(panelLeft, panelTop, panelLeft + 500, panelTop + 3, 0xFFFF49D7, 0xFF833DFF);
        graphics.fill(panelLeft + 118, panelTop + 42, panelLeft + 119, bottom - 10, 0xFF43304C);
        super.render(graphics, mouseX, mouseY, delta);

        drawCentered(graphics, this.title, this.width / 2, panelTop + 12, 0xFFFFE7FA);
        Component characterName = Component.literal(JennyCharacterCatalog.byId(selectedId)
                .map(JennyCharacterCatalog.Definition::displayName).orElse(""));
        drawCentered(graphics, Component.translatable("screen.jennyai.relationship.character_title", characterName),
                mainCenter, panelTop + 44, 0xFFFF91E8);
        if (snapshot == null || !selectedId.equals(snapshot.characterId())) {
            drawCentered(graphics, Component.translatable("screen.jennyai.relationship.waiting"),
                    mainCenter, panelTop + 90, 0xFFE8D6F4);
            return;
        }

        drawCentered(graphics, Component.translatable("screen.jennyai.relationship.level",
                Component.translatable("screen.jennyai.relationship.level." + snapshot.level())),
                mainCenter, panelTop + 67, 0xFFFF91E8);
        drawCentered(graphics, Component.translatable("screen.jennyai.relationship.progress", snapshot.progress()),
                mainCenter, panelTop + 89, 0xFFE8D6F4);
        int barLeft = mainCenter - 140;
        int barTop = panelTop + 103;
        graphics.fill(barLeft - 2, barTop - 2, barLeft + 282, barTop + 12, 0xFF4B3054);
        graphics.fill(barLeft, barTop, barLeft + 280, barTop + 8, 0xFF211A2A);
        int progressWidth = 278 * Math.max(0, Math.min(100, snapshot.progress())) / 100;
        if (progressWidth > 0)
            graphics.fillGradient(barLeft + 1, barTop + 1, barLeft + 1 + progressWidth, barTop + 7,
                    0xFFFF53D7, 0xFF9B52FF);

        if (snapshot.proposalPending()) {
            drawCentered(graphics, Component.translatable("screen.jennyai.relationship.proposal",
                    Component.translatable("screen.jennyai.relationship.level." + (snapshot.level() + 1))),
                    mainCenter, panelTop + 119, 0xFFFF9AE9);
        } else if (snapshot.canPropose()) {
            drawCentered(graphics, Component.translatable("screen.jennyai.relationship.can_propose"),
                    mainCenter, panelTop + 119, 0xFFE8EDFF);
        }

        graphics.fill(mainLeft, panelTop + 137, mainRight, panelTop + 258, 0xA81A1724);
        graphics.fill(mainLeft, panelTop + 137, mainLeft + 3, panelTop + 258, 0xFFB34CFF);
        graphics.drawString(this.font, Component.translatable("screen.jennyai.relationship.history"),
                mainLeft + 12, panelTop + 145, 0xFFFFB8F0, false);
        String[] lines = snapshot.history().isBlank() ? new String[0] : snapshot.history().split("\\n");
        int historyY = panelTop + 157;
        for (int i = 0; i < Math.min(8, lines.length) && historyY < panelTop + 250; i++) {
            for (var wrapped : this.font.split(Component.literal(lines[i]), 330)) {
                if (historyY >= panelTop + 250) break;
                graphics.drawString(this.font, wrapped, mainLeft + 10, historyY, 0xC9D1E2, false);
                historyY += 10;
            }
        }
        if (!snapshot.notice().isBlank())
            drawCentered(graphics, Component.literal(snapshot.notice()), mainCenter, panelTop + 260, 0xFFFFD879);
    }

    private void drawCentered(GuiGraphics graphics, Component text, int centerX, int y, int color) {
        var visual = text.getVisualOrderText();
        graphics.drawString(this.font, visual, centerX - this.font.width(visual) / 2, y, color, false);
    }

    @Override
    public void onClose() { Minecraft.getInstance().setScreen(parent); }

    @Override
    public boolean isPauseScreen() { return false; }
}
