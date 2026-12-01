package dev.jennyai;

import net.minecraft.network.RegistryFriendlyByteBuf;
import net.minecraft.network.codec.StreamCodec;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.resources.ResourceLocation;

/** Áudio MP3 curto enviado do servidor ao cliente que está perto da Jenny. */
public record JennyVoicePayload(byte[] audio) implements CustomPacketPayload {
    public static final int MAX_AUDIO_BYTES = 700 * 1024;
    public static final Type<JennyVoicePayload> TYPE = new Type<>(
            ResourceLocation.fromNamespaceAndPath("jennyai", "voice"));
    public static final StreamCodec<RegistryFriendlyByteBuf, JennyVoicePayload> CODEC =
            StreamCodec.of((buf, payload) -> buf.writeByteArray(payload.audio), JennyVoicePayload::new);

    private JennyVoicePayload(RegistryFriendlyByteBuf buf) {
        this(buf.readByteArray(MAX_AUDIO_BYTES));
    }

    @Override
    public Type<? extends CustomPacketPayload> type() {
        return TYPE;
    }
}
