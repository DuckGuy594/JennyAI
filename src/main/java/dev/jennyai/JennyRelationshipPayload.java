package dev.jennyai;

import net.minecraft.network.RegistryFriendlyByteBuf;
import net.minecraft.network.codec.StreamCodec;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.resources.ResourceLocation;

/** Pedido de leitura ou decisão do painel de relacionamento de um personagem. */
public record JennyRelationshipPayload(String characterId, String action) implements CustomPacketPayload {
    public static final Type<JennyRelationshipPayload> TYPE = new Type<>(
            ResourceLocation.fromNamespaceAndPath("jennyai", "relationship_action"));
    public static final StreamCodec<RegistryFriendlyByteBuf, JennyRelationshipPayload> CODEC =
            StreamCodec.of((buf, payload) -> {
                buf.writeUtf(payload.characterId(), 24);
                buf.writeUtf(payload.action(), 16);
            }, buf -> new JennyRelationshipPayload(buf.readUtf(24), buf.readUtf(16)));

    @Override
    public Type<? extends CustomPacketPayload> type() { return TYPE; }
}
