package dev.jennyai;

import net.minecraft.network.RegistryFriendlyByteBuf;
import net.minecraft.network.codec.StreamCodec;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.resources.ResourceLocation;

/** Pedido do cliente: abrir o menu ("open") ou executar uma ação em uma NPC. */
public record JennyMenuActionPayload(String characterId, String action) implements CustomPacketPayload {
    public static final Type<JennyMenuActionPayload> TYPE = new Type<>(
            ResourceLocation.fromNamespaceAndPath("jennyai", "menu_action"));
    public static final StreamCodec<RegistryFriendlyByteBuf, JennyMenuActionPayload> CODEC =
            StreamCodec.of((buf, payload) -> {
                buf.writeUtf(payload.characterId() == null ? "" : payload.characterId(), 24);
                buf.writeUtf(payload.action() == null ? "" : payload.action(), 24);
            }, buf -> new JennyMenuActionPayload(buf.readUtf(24), buf.readUtf(24)));

    @Override
    public Type<? extends CustomPacketPayload> type() { return TYPE; }
}
