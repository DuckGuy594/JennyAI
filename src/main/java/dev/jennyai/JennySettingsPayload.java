package dev.jennyai;

import net.minecraft.network.RegistryFriendlyByteBuf;
import net.minecraft.network.codec.StreamCodec;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.resources.ResourceLocation;

/** Alteração pequena enviada do painel do cliente ao servidor. */
public record JennySettingsPayload(String setting, int value) implements CustomPacketPayload {
    public static final Type<JennySettingsPayload> TYPE = new Type<>(
            ResourceLocation.fromNamespaceAndPath("jennyai", "settings_update"));
    public static final StreamCodec<RegistryFriendlyByteBuf, JennySettingsPayload> CODEC =
            StreamCodec.of((buf, payload) -> payload.write(buf), JennySettingsPayload::new);

    private JennySettingsPayload(RegistryFriendlyByteBuf buf) {
        this(buf.readUtf(64), buf.readInt());
    }

    private void write(RegistryFriendlyByteBuf buf) {
        buf.writeUtf(this.setting, 64);
        buf.writeInt(this.value);
    }

    @Override
    public Type<? extends CustomPacketPayload> type() {
        return TYPE;
    }
}
