package dev.jennyai;

import net.minecraft.network.RegistryFriendlyByteBuf;
import net.minecraft.network.codec.StreamCodec;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.resources.ResourceLocation;

/** Idioma do cliente, enviado no login para o modo "Auto" da IA. */
public record JennyLanguagePayload(String languageCode) implements CustomPacketPayload {
    public static final Type<JennyLanguagePayload> TYPE = new Type<>(
            ResourceLocation.fromNamespaceAndPath("jennyai", "client_language"));
    public static final StreamCodec<RegistryFriendlyByteBuf, JennyLanguagePayload> CODEC =
            StreamCodec.of((buf, payload) -> payload.write(buf), JennyLanguagePayload::new);

    private JennyLanguagePayload(RegistryFriendlyByteBuf buf) {
        this(buf.readUtf(32));
    }

    private void write(RegistryFriendlyByteBuf buf) {
        buf.writeUtf(this.languageCode == null ? "" : this.languageCode, 32);
    }

    @Override
    public Type<? extends CustomPacketPayload> type() {
        return TYPE;
    }
}
