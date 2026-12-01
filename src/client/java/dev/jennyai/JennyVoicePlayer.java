package dev.jennyai;

import javazoom.jl.decoder.Bitstream;
import javazoom.jl.decoder.Decoder;
import javazoom.jl.decoder.Header;
import javazoom.jl.decoder.SampleBuffer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.minecraft.client.Minecraft;
import org.lwjgl.BufferUtils;
import org.lwjgl.openal.AL10;

import java.io.ByteArrayInputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/** Decodifica o MP3 devolvido pelo Player2 e toca-o pelo OpenAL do Minecraft. */
final class JennyVoicePlayer {
    private static final int MAX_SECONDS = 30;
    private static int source;
    private static int buffer;

    private JennyVoicePlayer() {}

    static void registerTickCleanup() {
        ClientTickEvents.END_CLIENT_TICK.register(client -> cleanupIfFinished());
    }

    static void play(byte[] mp3) {
        if (mp3 == null || mp3.length == 0 || Minecraft.getInstance().player == null) return;
        try {
            PcmAudio pcm = decode(mp3);
            if (pcm == null) return;
            stopCurrent();
            ByteBuffer data = BufferUtils.createByteBuffer(pcm.samples.length * Short.BYTES)
                    .order(ByteOrder.nativeOrder());
            for (short sample : pcm.samples) data.putShort(sample);
            data.flip();

            buffer = AL10.alGenBuffers();
            source = AL10.alGenSources();
            int format = pcm.channels == 1 ? AL10.AL_FORMAT_MONO16 : AL10.AL_FORMAT_STEREO16;
            AL10.alBufferData(buffer, format, data, pcm.sampleRate);
            AL10.alSourcei(source, AL10.AL_BUFFER, buffer);
            AL10.alSourcei(source, AL10.AL_SOURCE_RELATIVE, AL10.AL_TRUE);
            AL10.alSource3f(source, AL10.AL_POSITION, 0.0f, 0.0f, 0.0f);
            AL10.alSourcef(source, AL10.AL_GAIN, 1.0f);
            AL10.alSourcePlay(source);
        } catch (Exception e) {
            JennyAi.LOG.warn("[jennyai] não consegui tocar a voz recebida do Player2: {}", e.toString());
            stopCurrent();
        }
    }

    private static PcmAudio decode(byte[] mp3) throws Exception {
        Bitstream stream = new Bitstream(new ByteArrayInputStream(mp3));
        Decoder decoder = new Decoder();
        ShortCollector samples = new ShortCollector();
        int sampleRate = -1;
        int channels = -1;
        try {
            Header frame;
            while ((frame = stream.readFrame()) != null) {
                SampleBuffer decoded = (SampleBuffer) decoder.decodeFrame(frame, stream);
                if (sampleRate < 0) {
                    sampleRate = decoded.getSampleFrequency();
                    channels = decoded.getChannelCount();
                }
                if (sampleRate != decoded.getSampleFrequency() || channels != decoded.getChannelCount())
                    throw new IllegalArgumentException("MP3 mudou de formato durante a fala");
                samples.add(decoded.getBuffer(), decoded.getBufferLength(), sampleRate * channels * MAX_SECONDS);
                stream.closeFrame();
            }
        } finally {
            stream.close();
        }
        if (samples.size() == 0 || sampleRate <= 0 || (channels != 1 && channels != 2)) return null;
        return new PcmAudio(samples.toArray(), sampleRate, channels);
    }

    private static void cleanupIfFinished() {
        if (source == 0) return;
        if (AL10.alGetSourcei(source, AL10.AL_SOURCE_STATE) != AL10.AL_PLAYING) stopCurrent();
    }

    private static void stopCurrent() {
        if (source != 0) {
            AL10.alSourceStop(source);
            AL10.alDeleteSources(source);
            source = 0;
        }
        if (buffer != 0) {
            AL10.alDeleteBuffers(buffer);
            buffer = 0;
        }
    }

    private record PcmAudio(short[] samples, int sampleRate, int channels) {}

    private static final class ShortCollector {
        private short[] values = new short[8192];
        private int size;

        void add(short[] source, int count, int maximum) {
            int accepted = Math.min(count, maximum - size);
            if (accepted <= 0) throw new IllegalArgumentException("fala excedeu 30 segundos");
            if (size + accepted > values.length) {
                int capacity = Math.max(size + accepted, Math.min(maximum, values.length * 2));
                values = java.util.Arrays.copyOf(values, capacity);
            }
            System.arraycopy(source, 0, values, size, accepted);
            size += accepted;
        }

        int size() { return size; }
        short[] toArray() { return java.util.Arrays.copyOf(values, size); }
    }
}
