package dev.jennyai;

import net.minecraft.network.RegistryFriendlyByteBuf;
import net.minecraft.network.codec.StreamCodec;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.resources.ResourceLocation;

/** Estado de configuração enviado pelo servidor para preencher e atualizar o painel. */
public record JennySettingsSnapshotPayload(
        boolean enableEmotions,
        boolean enableAutoGestures,
        boolean enableSounds,
        boolean enableAiAnimations,
        boolean enableAnimations,
        boolean enableVoice,
        int gestureFrequencyPercent,
        int soundFrequencyPercent,
        int reactionIntensity,
        int sceneProposalFrequencyPercent,
        int aiLanguageIndex,
        boolean canEdit,
        String pleasureHorizonsVersion,
        String adapterStatus,
        String notice
) implements CustomPacketPayload {
    public static final Type<JennySettingsSnapshotPayload> TYPE = new Type<>(
            ResourceLocation.fromNamespaceAndPath("jennyai", "settings_snapshot"));
    public static final StreamCodec<RegistryFriendlyByteBuf, JennySettingsSnapshotPayload> CODEC =
            StreamCodec.of((buf, payload) -> payload.write(buf), JennySettingsSnapshotPayload::new);

    private JennySettingsSnapshotPayload(RegistryFriendlyByteBuf buf) {
        this(buf.readBoolean(), buf.readBoolean(), buf.readBoolean(), buf.readBoolean(), buf.readBoolean(), buf.readBoolean(),
                buf.readInt(), buf.readInt(), buf.readInt(), buf.readInt(), buf.readInt(), buf.readBoolean(),
                buf.readUtf(128), buf.readUtf(512), buf.readUtf(256));
    }

    private void write(RegistryFriendlyByteBuf buf) {
        buf.writeBoolean(this.enableEmotions);
        buf.writeBoolean(this.enableAutoGestures);
        buf.writeBoolean(this.enableSounds);
        buf.writeBoolean(this.enableAiAnimations);
        buf.writeBoolean(this.enableAnimations);
        buf.writeBoolean(this.enableVoice);
        buf.writeInt(this.gestureFrequencyPercent);
        buf.writeInt(this.soundFrequencyPercent);
        buf.writeInt(this.reactionIntensity);
        buf.writeInt(this.sceneProposalFrequencyPercent);
        buf.writeInt(this.aiLanguageIndex);
        buf.writeBoolean(this.canEdit);
        buf.writeUtf(this.pleasureHorizonsVersion, 128);
        buf.writeUtf(this.adapterStatus, 512);
        buf.writeUtf(this.notice, 256);
    }

    @Override
    public Type<? extends CustomPacketPayload> type() {
        return TYPE;
    }
}
