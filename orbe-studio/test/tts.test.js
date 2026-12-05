import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { cleanText, createTts, encodeWavToMp3, parseWav, TtsError } from "../src/tts.js";

const silentLog = { info() {}, warn() {}, error() {}, log() {} };

function makeWav({ seconds = 0.25, sampleRate = 22050, channels = 1 } = {}) {
  const frames = Math.max(1, Math.round(seconds * sampleRate));
  const dataSize = frames * channels * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(channels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * channels * 2, 28);
  buffer.writeUInt16LE(channels * 2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataSize, 40);
  for (let frame = 0; frame < frames; frame += 1) {
    const value = Math.round(Math.sin((frame / sampleRate) * Math.PI * 2 * 440) * 12000);
    for (let channel = 0; channel < channels; channel += 1) {
      buffer.writeInt16LE(value, 44 + (frame * channels + channel) * 2);
    }
  }
  return buffer;
}

function sapiRunner({ voices = [], onSynthesize = null } = {}) {
  return async (file, args) => {
    assert.equal(file, "powershell.exe");
    if (args.includes("-List")) {
      return { stdout: JSON.stringify(voices), stderr: "" };
    }
    const outIndex = args.indexOf("-OutPath");
    const outPath = outIndex >= 0 ? args[outIndex + 1] : "";
    if (onSynthesize) onSynthesize(args);
    fs.writeFileSync(outPath, makeWav({ seconds: 0.4 }));
    return { stdout: "", stderr: "" };
  };
}

const VOICES = [
  { name: "Microsoft Maria Desktop", culture: "pt-BR", gender: "Female", enabled: true },
  { name: "Microsoft Francisca Desktop", culture: "pt-BR", gender: "Female", enabled: true },
  { name: "Microsoft Zira Desktop", culture: "en-US", gender: "Female", enabled: true }
];

function baseConfig(tts = {}) {
  return {
    tts: {
      enabled: true,
      engine: "auto",
      voice: "",
      piperPath: "",
      voicePath: "",
      espeakData: "",
      maxChars: 600,
      timeoutMs: 5000,
      bitrate: 64,
      ...tts
    }
  };
}

test("cleanText remove markdown, ações e emojis sem inventar texto", () => {
  assert.equal(
    cleanText("**Oi!** *acena* [link](https://exemplo.test) 😀 Tudo bem?", 80),
    "Oi! link Tudo bem?"
  );
  assert.equal(cleanText("   ", 80), "");
  assert.equal(cleanText("a".repeat(200), 80).length, 80);
  assert.equal(cleanText("Primeira frase. Segunda frase longa.", 25), "Primeira frase.");
});

test("parseWav e encodeWavToMp3 geram um MP3 válido", async () => {
  const wav = makeWav({ seconds: 0.3 });
  const parsed = parseWav(wav);
  assert.equal(parsed.channels, 1);
  assert.equal(parsed.sampleRate, 22050);
  assert.equal(parsed.bitsPerSample, 16);

  const mp3 = await encodeWavToMp3(wav, { bitrate: 64 });
  assert.ok(mp3.buffer.length > 500);
  assert.equal(mp3.buffer[0], 0xff);
  assert.equal(mp3.buffer[1] & 0xe0, 0xe0);
  assert.ok(mp3.durationMs >= 250 && mp3.durationMs <= 400);
});

test("parseWav recusa arquivo que não é WAV", () => {
  assert.throws(() => parseWav(Buffer.from("não é wav")), TtsError);
});

test("status escolhe a voz feminina pt-BR e o SAPI em auto", async () => {
  const tts = createTts(baseConfig(), silentLog, { run: sapiRunner({ voices: VOICES }) });
  const status = await tts.status();
  assert.equal(status.engine, "sapi");
  assert.equal(status.available, true);
  assert.equal(status.reason, "ready");
  assert.equal(status.voice, "Microsoft Maria Desktop");
  assert.equal(status.format, "mp3");
  assert.equal(status.voices.length, 2);
  assert.ok(status.voices.every((voice) => voice.ptBR));
  assert.ok(!status.voices.some((voice) => voice.name === "Microsoft Zira Desktop"));
});

test("speak gera data URI MP3 com a voz escolhida", async () => {
  let seen = null;
  const tts = createTts(baseConfig(), silentLog, {
    run: sapiRunner({
      voices: VOICES,
      onSynthesize: (args) => {
        seen = args;
      }
    })
  });
  const result = await tts.speak("Oi! Esta é a Jenny.", {
    voiceIds: ["sapi:Microsoft Maria Desktop"],
    speed: 1
  });
  assert.equal(result.engine, "sapi");
  assert.equal(result.voice, "Microsoft Maria Desktop");
  assert.match(result.audio, /^data:audio\/mpeg;base64,/);
  assert.ok(result.bytes > 500);
  assert.ok(seen.includes("-Voice"));
  assert.ok(seen.includes("Microsoft Maria Desktop"));
  assert.ok(!JSON.stringify(result).includes("Oi! Esta é a Jenny."));
});

test("speak usa a voz configurada e aceita voz do addon", async () => {
  let seen = null;
  const tts = createTts(baseConfig({ voice: "Microsoft Francisca Desktop" }), silentLog, {
    run: sapiRunner({
      voices: VOICES,
      onSynthesize: (args) => { seen = args; }
    })
  });
  const status = await tts.status();
  assert.equal(status.voice, "Microsoft Francisca Desktop");
  await tts.speak("Oi.", { voiceIds: ["orbe"] });
  assert.ok(seen.includes("Microsoft Francisca Desktop"));

  await tts.speak("Oi.", { voiceIds: ["sapi:Microsoft Maria Desktop"] });
  assert.ok(seen.includes("Microsoft Maria Desktop"));
});

test("status avisa quando a voz configurada não está instalada", async () => {
  const tts = createTts(baseConfig({ voice: "Voz Que Não Existe" }), silentLog, {
    run: sapiRunner({ voices: VOICES })
  });
  const status = await tts.status();
  assert.equal(status.available, false);
  assert.equal(status.reason, "voice_not_found");
  assert.equal(status.voice, "");
});

test("speak valida texto vazio, desativado e ausência de voz", async () => {
  const disabled = createTts(baseConfig({ enabled: false }), silentLog, {
    run: sapiRunner({ voices: VOICES })
  });
  await assert.rejects(() => disabled.speak("Oi."), (error) => error.status === 501);

  const empty = createTts(baseConfig(), silentLog, { run: sapiRunner({ voices: VOICES }) });
  await assert.rejects(() => empty.speak("  **  "), (error) => error.status === 400);

  const noVoice = createTts(baseConfig(), silentLog, { run: sapiRunner({ voices: [] }) });
  await assert.rejects(() => noVoice.speak("Oi."), (error) => error.status === 501);
});

test("speak não vaza o texto quando o processo falha", async () => {
  const tts = createTts(baseConfig(), silentLog, {
    run: async (file, args) => {
      if (args.includes("-List")) return { stdout: JSON.stringify(VOICES), stderr: "" };
      throw new TtsError("powershell.exe terminou com código 1", 502, "process_failed");
    }
  });
  const secret = "texto que não pode aparecer no erro";
  await assert.rejects(
    () => tts.speak(secret),
    (error) => error.status === 502 && !error.message.includes(secret)
  );
});

test("speak respeita timeout devolvido pelo processo", async () => {
  const tts = createTts(baseConfig(), silentLog, {
    run: async (file, args) => {
      if (args.includes("-List")) return { stdout: JSON.stringify(VOICES), stderr: "" };
      throw new TtsError("o mecanismo de voz não respondeu a tempo", 504, "timeout");
    }
  });
  await assert.rejects(() => tts.speak("Oi."), (error) => error.status === 504);
});

test("engine piper usa o executável e a voz configurados", async () => {
  const dir = fs.mkdtempSync(`${process.env.TEMP || "."}\\orbe-piper-test-`);
  const piperPath = `${dir}\\piper.exe`;
  const voicePath = `${dir}\\voz.onnx`;
  fs.writeFileSync(piperPath, "");
  fs.writeFileSync(voicePath, "");
  try {
    const tts = createTts(baseConfig({
      engine: "piper",
      piperPath,
      voicePath
    }), silentLog, {
      run: async (file, args) => {
        assert.equal(file, piperPath);
        const outIndex = args.indexOf("--output_file");
        fs.writeFileSync(args[outIndex + 1], makeWav({ seconds: 0.2 }));
        return { stdout: "", stderr: "" };
      }
    });
    const status = await tts.status();
    assert.equal(status.engine, "piper");
    assert.equal(status.voice, "voz.onnx");
    const result = await tts.speak("Oi.", { speed: 1.2 });
    assert.equal(result.engine, "piper");
    assert.match(result.audio, /^data:audio\/mpeg;base64,/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
