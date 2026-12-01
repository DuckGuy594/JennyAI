package dev.jennyai;

import net.minecraft.network.RegistryFriendlyByteBuf;
import net.minecraft.network.codec.StreamCodec;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.resources.ResourceLocation;

/** Visão de relacionamento individual enviada pelo servidor ao painel. */
public record JennyRelationshipSnapshotPayload(String characterId, int level, int progress, boolean proposalPending,
                                               boolean canPropose, String history, String notice)
        implements CustomPacketPayload {
    public static final Type<JennyRelationshipSnapshotPayload> TYPE = new Type<>(
            ResourceLocation.fromNamespaceAndPath("jennyai", "relationship_snapshot"));
    public static final StreamCodec<RegistryFriendlyByteBuf, JennyRelationshipSnapshotPayload> CODEC =
            StreamCodec.of((buf, payload) -> {
                buf.writeUtf(payload.characterId(), 24);
                buf.writeInt(payload.level());
                buf.writeInt(payload.progress());
                buf.writeBoolean(payload.proposalPending());
                buf.writeBoolean(payload.canPropose());
                buf.writeUtf(payload.history(), 2048);
                buf.writeUtf(payload.notice(), 256);
            }, buf -> new JennyRelationshipSnapshotPayload(buf.readUtf(24), buf.readInt(), buf.readInt(),
                    buf.readBoolean(), buf.readBoolean(), buf.readUtf(2048), buf.readUtf(256)));

    @Override
    public Type<? extends CustomPacketPayload> type() { return TYPE; }
}
