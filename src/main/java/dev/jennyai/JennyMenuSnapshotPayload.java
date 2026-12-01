package dev.jennyai;

import net.minecraft.network.RegistryFriendlyByteBuf;
import net.minecraft.network.codec.StreamCodec;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.resources.ResourceLocation;

/** Estado do menu radial enviado pelo servidor. */
public record JennyMenuSnapshotPayload(String characterId, String displayName, int level, int desire,
                                       int enabledMask, String disabledReasons, boolean sitting, boolean sleeping,
                                       boolean open, String notice) implements CustomPacketPayload {
    public static final Type<JennyMenuSnapshotPayload> TYPE = new Type<>(
            ResourceLocation.fromNamespaceAndPath("jennyai", "menu_snapshot"));
    public static final StreamCodec<RegistryFriendlyByteBuf, JennyMenuSnapshotPayload> CODEC =
            StreamCodec.of((buf, payload) -> {
                buf.writeUtf(payload.characterId(), 24);
                buf.writeUtf(payload.displayName(), 48);
                buf.writeInt(payload.level());
                buf.writeInt(payload.desire());
                buf.writeInt(payload.enabledMask());
                buf.writeUtf(payload.disabledReasons(), 1024);
                buf.writeBoolean(payload.sitting());
                buf.writeBoolean(payload.sleeping());
                buf.writeBoolean(payload.open());
                buf.writeUtf(payload.notice(), 512);
            }, buf -> new JennyMenuSnapshotPayload(buf.readUtf(24), buf.readUtf(48), buf.readInt(), buf.readInt(),
                    buf.readInt(), buf.readUtf(1024), buf.readBoolean(), buf.readBoolean(), buf.readBoolean(),
                    buf.readUtf(512)));

    @Override
    public Type<? extends CustomPacketPayload> type() { return TYPE; }
}
