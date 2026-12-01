package dev.jennyai;

import net.fabricmc.fabric.api.client.networking.v1.ClientPlayNetworking;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.ChatScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import net.minecraft.util.FormattedCharSequence;
import org.lwjgl.glfw.GLFW;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Menu radial de interação. O servidor decide o que está disponível; o cliente só desenha e envia a escolha. */
public final class JennyRadialMenuScreen extends Screen {
    private static JennyMenuSnapshotPayload pending;

    private final JennyMenuSnapshotPayload snapshot;
    private final Map<String, String> disabledReasons = new HashMap<>();
    private int[][] bounds = new int[0][];
    private int[] centerBounds = new int[0];
    private int hovered = -1;
    private boolean hoveredCenter;
    private String notice;

    public JennyRadialMenuScreen(JennyMenuSnapshotPayload snapshot) {
        super(Component.translatable("screen.jennyai.radial.title"));
        this.snapshot = snapshot;
        this.notice = snapshot.notice();
        for (String line : snapshot.disabledReasons().split("\n")) {
            int split = line.indexOf('|');
            if (split > 0) disabledReasons.put(line.substring(0, split), line.substring(split + 1));
        }
    }

    /** Chamado pela thread do cliente quando o servidor abre o menu (primeiro encontro ou tecla). */
    public static void receive(JennyMenuSnapshotPayload payload) {
        if (!payload.open()) return;
        Minecraft client = Minecraft.getInstance();
        if (client.screen == null) client.setScreen(new JennyRadialMenuScreen(payload));
        else pending = payload;
    }

    /** Abre um menu que chegou enquanto o jogador estava em outra tela. */
    public static void tickPending(Minecraft client) {
        if (pending == null || client.screen != null) return;
        JennyMenuSnapshotPayload payload = pending;
        pending = null;
        client.setScreen(new JennyRadialMenuScreen(payload));
    }

    @Override
    public void render(GuiGraphics graphics, int mouseX, int mouseY, float delta) {
        // O fundo (desfoque do menu) precisa ser desenhado ANTES do radial. Chamar super.render()
        // no fim aplicaria o desfoque por cima do próprio menu, deixando tudo borrado.
        renderBackground(graphics, mouseX, mouseY, delta);

        int cx = this.width / 2;
        int cy = this.height / 2;
        int radius = Math.max(96, Math.min(168, Math.min(this.width, this.height) / 2 - 18));
        int ring = (int) (radius * 0.82);
        int buttonWidth = Math.max(64, Math.min(92, (int) (2 * Math.PI * ring / 10 * 0.86)));
        int buttonHeight = 20;

        drawCircle(graphics, cx, cy, radius, 0xFF0E0B16);
        drawCircle(graphics, cx, cy, radius - 3, 0xFF181222);
        drawOrbit(graphics, cx, cy, radius - 7, 0xFF6B3A8C);

        List<String> actions = JennyMenuActions.ORDER;
        bounds = new int[actions.size()][];
        hovered = -1;

        for (int i = 0; i < actions.size(); i++) {
            double angle = -Math.PI / 2.0 + i * (2.0 * Math.PI / actions.size());
            int bx = cx + (int) Math.round(Math.cos(angle) * ring) - buttonWidth / 2;
            int by = cy + (int) Math.round(Math.sin(angle) * ring) - buttonHeight / 2;
            bx = Math.max(2, Math.min(this.width - buttonWidth - 2, bx));
            by = Math.max(2, Math.min(this.height - buttonHeight - 2, by));
            bounds[i] = new int[]{bx, by, bx + buttonWidth, by + buttonHeight};

            boolean enabled = (snapshot.enabledMask() & (1 << i)) != 0;
            boolean hover = mouseX >= bx && mouseX < bx + buttonWidth
                    && mouseY >= by && mouseY < by + buttonHeight;
            if (hover) hovered = i;

            int background = !enabled ? 0xFF2A2430 : hover ? 0xFFB84CFF : 0xFF402A55;
            int border = !enabled ? 0xFF5A5060 : hover ? 0xFFFFB8F0 : 0xFF8E5BB8;
            graphics.fill(bx - 1, by - 1, bx + buttonWidth + 1, by + buttonHeight + 1, border);
            graphics.fill(bx, by, bx + buttonWidth, by + buttonHeight, background);

            Component label = actionLabel(actions.get(i));
            drawCentered(graphics, label, bx + buttonWidth / 2, by + (buttonHeight - 8) / 2,
                    enabled ? 0xFFFFFFFF : 0xFFB9AFC7);
        }

        int centerRadius = Math.max(48, (int) (radius * 0.36));
        drawCircle(graphics, cx, cy, centerRadius, 0xFF221830);

        drawCentered(graphics, Component.literal(snapshot.displayName()), cx, cy - centerRadius + 10, 0xFFFFE7FA);
        Component level = Component.translatable("screen.jennyai.radial.level",
                Component.translatable("screen.jennyai.relationship.level." + snapshot.level()));
        drawCentered(graphics, level, cx, cy - centerRadius + 24, 0xFFFF91E8);

        Component desireLabel = Component.translatable("screen.jennyai.radial.desire");
        drawCentered(graphics, desireLabel, cx, cy - 10, 0xFFE8D6F4);
        int barWidth = 80;
        int barLeft = cx - barWidth / 2;
        int barTop = cy + 2;
        graphics.fill(barLeft - 1, barTop - 1, barLeft + barWidth + 1, barTop + 7, 0xFF4B3054);
        graphics.fill(barLeft, barTop, barLeft + barWidth, barTop + 6, 0xFF211A2A);
        int desireWidth = barWidth * Math.max(0, Math.min(100, snapshot.desire())) / 100;
        if (desireWidth > 0)
            graphics.fillGradient(barLeft, barTop, barLeft + desireWidth, barTop + 6, 0xFFFF53D7, 0xFF9B52FF);

        int chooseWidth = 96;
        int chooseHeight = 18;
        int chooseX = cx - chooseWidth / 2;
        int chooseY = cy + 16;
        centerBounds = new int[]{chooseX, chooseY, chooseX + chooseWidth, chooseY + chooseHeight};
        hoveredCenter = mouseX >= chooseX && mouseX < chooseX + chooseWidth
                && mouseY >= chooseY && mouseY < chooseY + chooseHeight;
        graphics.fill(chooseX - 1, chooseY - 1, chooseX + chooseWidth + 1, chooseY + chooseHeight + 1,
                hoveredCenter ? 0xFFFFB8F0 : 0xFF8E5BB8);
        graphics.fill(chooseX, chooseY, chooseX + chooseWidth, chooseY + chooseHeight,
                hoveredCenter ? 0xFFB84CFF : 0xFF402A55);
        drawCentered(graphics, Component.translatable("screen.jennyai.radial.choose"),
                cx, chooseY + (chooseHeight - 8) / 2, 0xFFFFFFFF);

        int noticeY = this.height - 38;
        if (notice != null && !notice.isBlank()) {
            List<FormattedCharSequence> lines = this.font.split(Component.literal(notice), this.width - 40);
            for (int i = 0; i < Math.min(3, lines.size()); i++)
                graphics.drawCenteredString(this.font, lines.get(i), cx, noticeY + i * 10, 0xFFFFD879);
        } else {
            drawCentered(graphics, Component.translatable("screen.jennyai.radial.close_hint"),
                    cx, this.height - 24, 0xFFB9A8C9);
        }

        if (hovered >= 0) {
            String action = actions.get(hovered);
            boolean enabled = (snapshot.enabledMask() & (1 << hovered)) != 0;
            if (!enabled) {
                String reason = disabledReasons.getOrDefault(action,
                        Component.translatable("screen.jennyai.radial.unavailable").getString());
                graphics.renderTooltip(this.font, Component.literal(reason), mouseX, mouseY);
            }
        }
    }

    private Component actionLabel(String action) {
        String key = switch (action) {
            case JennyMenuActions.SIT -> snapshot.sitting() ? "stand" : "sit";
            case JennyMenuActions.LIE -> snapshot.sleeping() ? "wake" : "lie";
            default -> action;
        };
        return Component.translatable("screen.jennyai.radial." + key);
    }

    private void drawCircle(GuiGraphics graphics, int cx, int cy, int radius, int color) {
        for (int y = -radius; y <= radius; y++) {
            int x = (int) Math.sqrt((double) radius * radius - (double) y * y);
            graphics.fill(cx - x, cy + y, cx + x, cy + y + 1, color);
        }
    }

    private void drawOrbit(GuiGraphics graphics, int cx, int cy, int radius, int color) {
        for (int degrees = 0; degrees < 360; degrees += 6) {
            double angle = Math.toRadians(degrees);
            int x = cx + (int) Math.round(Math.cos(angle) * radius);
            int y = cy + (int) Math.round(Math.sin(angle) * radius);
            graphics.fill(x - 1, y - 1, x + 2, y + 2, color);
        }
    }

    private void drawCentered(GuiGraphics graphics, Component text, int centerX, int y, int color) {
        var visual = text.getVisualOrderText();
        graphics.drawString(this.font, visual, centerX - this.font.width(visual) / 2, y, color, true);
    }

    @Override
    public boolean mouseClicked(double mouseX, double mouseY, int button) {
        if (button != 0) return super.mouseClicked(mouseX, mouseY, button);

        if (hovered >= 0 && bounds.length > hovered) {
            String action = JennyMenuActions.ORDER.get(hovered);
            boolean enabled = (snapshot.enabledMask() & (1 << hovered)) != 0;
            if (!enabled) {
                notice = disabledReasons.getOrDefault(action,
                        Component.translatable("screen.jennyai.radial.unavailable").getString());
                return true;
            }
            activate(action);
            return true;
        }
        if (hoveredCenter && centerBounds.length == 4) {
            activate(JennyMenuActions.CHOOSE);
            return true;
        }
        return super.mouseClicked(mouseX, mouseY, button);
    }

    private void activate(String action) {
        if (JennyMenuActions.TALK.equals(action)) {
            Minecraft.getInstance().setScreen(new ChatScreen(""));
            return;
        }
        if (ClientPlayNetworking.canSend(JennyMenuActionPayload.TYPE))
            ClientPlayNetworking.send(new JennyMenuActionPayload(snapshot.characterId(), action));
        onClose();
    }

    @Override
    public boolean keyPressed(int keyCode, int scanCode, int modifiers) {
        if (keyCode == GLFW.GLFW_KEY_R) {
            onClose();
            return true;
        }
        return super.keyPressed(keyCode, scanCode, modifiers);
    }

    @Override
    public void onClose() {
        Minecraft.getInstance().setScreen(null);
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }
}
