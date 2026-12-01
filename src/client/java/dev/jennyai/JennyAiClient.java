package dev.jennyai;

import com.mojang.blaze3d.platform.InputConstants;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayConnectionEvents;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayNetworking;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import org.lwjgl.glfw.GLFW;

/** Inicialização de código que existe somente no cliente do Minecraft. */
public final class JennyAiClient implements ClientModInitializer {
    private static final KeyMapping OPEN_PANEL = KeyBindingHelper.registerKeyBinding(new KeyMapping(
            "key.jennyai.open_panel",
            InputConstants.Type.KEYSYM,
            GLFW.GLFW_KEY_H,
            "category.jennyai"
    ));
    private static final KeyMapping OPEN_MENU = KeyBindingHelper.registerKeyBinding(new KeyMapping(
            "key.jennyai.radial_menu",
            InputConstants.Type.KEYSYM,
            GLFW.GLFW_KEY_R,
            "category.jennyai"
    ));
    private static String lastSentLanguage = "";

    @Override
    public void onInitializeClient() {
        ClientPlayNetworking.registerGlobalReceiver(JennySettingsSnapshotPayload.TYPE,
                (payload, context) -> JennyAiScreen.receiveSnapshot(payload));
        ClientPlayNetworking.registerGlobalReceiver(JennyRelationshipSnapshotPayload.TYPE,
                (payload, context) -> JennyRelationshipScreen.receiveSnapshot(payload));
        ClientPlayNetworking.registerGlobalReceiver(JennyMenuSnapshotPayload.TYPE,
                (payload, context) -> context.client().execute(() -> JennyRadialMenuScreen.receive(payload)));
        ClientPlayNetworking.registerGlobalReceiver(JennyVoicePayload.TYPE,
                (payload, context) -> context.client().execute(() -> JennyVoicePlayer.play(payload.audio())));
        JennyVoicePlayer.registerTickCleanup();
        ClientPlayConnectionEvents.JOIN.register((handler, sender, client) -> {
            lastSentLanguage = "";
            sendLanguage(client);
        });
        ClientPlayConnectionEvents.DISCONNECT.register((handler, client) -> lastSentLanguage = "");
        ClientTickEvents.END_CLIENT_TICK.register(JennyAiClient::handleKeyPress);
    }

    private static void sendLanguage(Minecraft client) {
        if (client.player == null) return;
        String code = client.options.languageCode;
        if (code == null || code.equals(lastSentLanguage)) return;
        if (ClientPlayNetworking.canSend(JennyLanguagePayload.TYPE)) {
            ClientPlayNetworking.send(new JennyLanguagePayload(code));
            lastSentLanguage = code;
        }
    }

    private static void handleKeyPress(Minecraft client) {
        sendLanguage(client);
        while (OPEN_PANEL.consumeClick()) {
            if (client.player != null && client.screen == null) {
                client.setScreen(new JennyAiScreen());
            }
        }
        while (OPEN_MENU.consumeClick()) {
            if (client.player == null) continue;
            if (client.screen instanceof JennyRadialMenuScreen) {
                client.setScreen(null);
                continue;
            }
            if (client.screen == null && ClientPlayNetworking.canSend(JennyMenuActionPayload.TYPE)) {
                ClientPlayNetworking.send(new JennyMenuActionPayload("", "open"));
            }
        }
        JennyRadialMenuScreen.tickPending(client);
    }
}
