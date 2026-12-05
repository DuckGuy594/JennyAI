import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createMp3Encoder } from "wasm-media-encoders";

const SAPI_SCRIPT = fileURLToPath(new URL("./tts-sapi.ps1", import.meta.url));
const DEFAULT_MAX_CHARS = 600;
const DEFAULT_TIMEOUT_MS = 20000;
const MAX_WAV_BYTES = 8 * 1024 * 1024;
// O JennyAI recusa áudio acima de 700 KB (JennyVoicePayload.MAX_AUDIO_BYTES).
const MAX_MP3_BYTES = 700 * 1024;
const MAX_OUTPUT_BYTES = 256 * 1024;
const VOICE_CACHE_MS = 30000;
const ENGINES = new Set(["auto", "sapi", "piper", "none"]);

export class TtsError extends Error {
  constructor(message, status = 502, code = "tts_error") {
    super(message);
    this.name = "TtsError";
    this.status = status;
    this.code = code;
  }
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function normalizeEngine(value) {
  const engine = String(value ?? "auto").trim().toLowerCase();
  return ENGINES.has(engine) ? engine : "auto";
}

function normalizeSpeed(value) {
  const speed = Number(value);
  return Number.isFinite(speed) ? clamp(speed, 0.5, 2) : 1;
}

/**
 * Limpa o texto vindo do modelo antes de falar. Remove markdown, links, ações
 * entre asteriscos e emojis, sem inventar conteúdo. O limite é aplicado no
 * fim, preferindo um fim de frase.
 */
export function cleanText(value, maxChars = DEFAULT_MAX_CHARS) {
  let text = String(value ?? "");

  text = text.replace(/```[\s\S]*?```/g, " ");
  text = text.replace(/`([^`]*)`/g, "$1");
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  text = text.replace(/https?:\/\/\S+/gi, " ");
  text = text.replace(/<[^>]{1,200}>/g, " ");
  text = text.replace(/\*\*([^*\n]{1,160})\*\*/g, "$1");
  text = text.replace(/__([^_\n]{1,160})__/g, "$1");
  text = text.replace(/\*[^*\n]{1,160}\*/g, " ");
  text = text.replace(/(?<!\w)_[^_\n]{1,160}_(?!\w)/g, " ");
  text = text.replace(/[*_~`]/g, " ");
  text = text.replace(/\p{Extended_Pictographic}/gu, " ");
  text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ");
  text = text.replace(/\s+/g, " ").trim();

  const limit = Math.max(10, Math.trunc(Number(maxChars) || DEFAULT_MAX_CHARS));
  if (text.length > limit) {
    const slice = text.slice(0, limit);
    const cut = Math.max(
      slice.lastIndexOf("."),
      slice.lastIndexOf("!"),
      slice.lastIndexOf("?"),
      slice.lastIndexOf(";"),
      slice.lastIndexOf(":")
    );
    text = (cut >= Math.floor(limit * 0.5) ? slice.slice(0, cut + 1) : slice).trim();
  }
  return text;
}

/** Lê um WAV PCM 16-bit mono/estéreo gerado pelo SAPI ou pelo Piper. */
export function parseWav(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 44) {
    throw new TtsError("o mecanismo de voz não devolveu um WAV válido", 502, "invalid_wav");
  }
  if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") {
    throw new TtsError("o mecanismo de voz não devolveu um WAV válido", 502, "invalid_wav");
  }

  let offset = 12;
  let format = null;
  let data = null;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (body + size > buffer.length) break;
    if (id === "fmt " && size >= 16) {
      format = {
        audioFormat: buffer.readUInt16LE(body),
        channels: buffer.readUInt16LE(body + 2),
        sampleRate: buffer.readUInt32LE(body + 4),
        byteRate: buffer.readUInt32LE(body + 8),
        blockAlign: buffer.readUInt16LE(body + 12),
        bitsPerSample: buffer.readUInt16LE(body + 14)
      };
    } else if (id === "data") {
      data = buffer.subarray(body, body + size);
    }
    offset = body + size + (size & 1);
  }

  if (!format || !data || data.length === 0) {
    throw new TtsError("o WAV não tem dados de áudio", 502, "invalid_wav");
  }
  if (format.audioFormat !== 1 || format.bitsPerSample !== 16 || ![1, 2].includes(format.channels)) {
    throw new TtsError("formato de WAV não suportado", 502, "unsupported_wav");
  }
  if (format.sampleRate < 8000 || format.sampleRate > 48000) {
    throw new TtsError("taxa de amostragem do WAV não suportada", 502, "unsupported_wav");
  }
  return { ...format, data };
}

/** Converte o WAV em MP3 e devolve também a duração aproximada. */
export async function encodeWavToMp3(buffer, { bitrate = 64 } = {}) {
  const wav = parseWav(buffer);
  const encoder = await createMp3Encoder();
  encoder.configure({
    sampleRate: wav.sampleRate,
    channels: wav.channels,
    bitrate: clamp(Math.trunc(Number(bitrate) || 64), 32, 128)
  });

  const frames = [];
  const frameSamples = 1152;
  const bytesPerFrame = frameSamples * wav.channels * 2;

  for (let offset = 0; offset < wav.data.length; offset += bytesPerFrame) {
    const end = Math.min(offset + bytesPerFrame, wav.data.length);
    const samples = Math.floor((end - offset) / (wav.channels * 2));
    if (samples <= 0) break;
    const left = new Float32Array(samples);
    const right = wav.channels === 2 ? new Float32Array(samples) : null;
    for (let index = 0; index < samples; index += 1) {
      const base = offset + index * wav.channels * 2;
      left[index] = wav.data.readInt16LE(base) / 32768;
      if (right) right[index] = wav.data.readInt16LE(base + 2) / 32768;
    }
    const encoded = encoder.encode(right ? [left, right] : [left]);
    if (encoded.length) frames.push(Buffer.from(encoded));
  }

  const tail = encoder.finalize();
  if (tail.length) frames.push(Buffer.from(tail));
  const mp3 = Buffer.concat(frames);
  if (mp3.length === 0) {
    throw new TtsError("o encoder não gerou áudio", 502, "empty_mp3");
  }
  if (mp3.length > MAX_MP3_BYTES) {
    throw new TtsError("o áudio passou do limite de 700 KB do JennyAI", 502, "audio_too_large");
  }

  const totalSamples = wav.data.length / (wav.channels * 2);
  return {
    buffer: mp3,
    durationMs: Math.round((totalSamples / wav.sampleRate) * 1000),
    sampleRate: wav.sampleRate,
    channels: wav.channels
  };
}

function runProcess(file, args, { input = null, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(file, args, { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    } catch (error) {
      reject(new TtsError(`não consegui iniciar ${path.basename(file)}`, 501, "spawn_failed"));
      return;
    }

    let stdout = "";
    let stderr = "";
    let settled = false;
    let timer = null;

    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (error) reject(error);
      else resolve(value);
    };

    const append = (current, chunk) => {
      if (current.length >= MAX_OUTPUT_BYTES) return current;
      return (current + chunk.toString("utf8")).slice(0, MAX_OUTPUT_BYTES);
    };

    child.stdout?.on("data", (chunk) => { stdout = append(stdout, chunk); });
    child.stderr?.on("data", (chunk) => { stderr = append(stderr, chunk); });
    child.on("error", (error) => {
      const missing = error?.code === "ENOENT";
      finish(new TtsError(
        missing ? `${path.basename(file)} não encontrado` : `falha ao iniciar ${path.basename(file)}`,
        501,
        missing ? "not_found" : "spawn_failed"
      ));
    });
    child.on("close", (code) => {
      if (code === 0) finish(null, { stdout, stderr });
      else finish(new TtsError(
        `${path.basename(file)} terminou com código ${code}`,
        502,
        "process_failed"
      ));
    });

    timer = setTimeout(() => {
      try { child.kill(); } catch { /* já terminou */ }
      finish(new TtsError("o mecanismo de voz não respondeu a tempo", 504, "timeout"));
    }, Math.max(1000, timeoutMs));

    if (input !== null) child.stdin?.end(input, "utf8");
    else child.stdin?.end();
  });
}

function parseVoiceList(raw) {
  const text = String(raw ?? "").replace(/^\uFEFF/, "").trim();
  if (!text) return [];
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  const list = Array.isArray(parsed) ? parsed : [parsed];
  return list
    .filter((voice) => voice && typeof voice === "object")
    .map((voice) => {
      const name = String(voice.name ?? "").trim();
      const culture = String(voice.culture ?? "").trim();
      return {
        name,
        culture,
        gender: String(voice.gender ?? "").trim(),
        enabled: voice.enabled !== false,
        ptBR: /^pt-BR/i.test(culture)
      };
    })
    .filter((voice) => voice.name && voice.enabled);
}

function chooseSapiVoice(voices, requested) {
  const wanted = String(requested ?? "").trim().replace(/^sapi:/i, "");
  if (wanted) {
    const exact = voices.find((voice) => voice.name.toLowerCase() === wanted.toLowerCase());
    if (exact) return exact;
  }
  const ptBR = voices.filter((voice) => voice.ptBR);
  return ptBR.find((voice) => voice.gender.toLowerCase() === "female") ?? ptBR[0] ?? null;
}

export function createTts(config, log = console, options = {}) {
  const run = options.run ?? runProcess;
  const cache = { at: 0, voices: [] };
  let warned = false;

  function settings() {
    const tts = config.tts ?? {};
    return {
      enabled: tts.enabled !== false,
      engine: normalizeEngine(tts.engine),
      voice: String(tts.voice ?? "").trim(),
      piperPath: String(tts.piperPath ?? "").trim(),
      voicePath: String(tts.voicePath ?? "").trim(),
      espeakData: String(tts.espeakData ?? "").trim(),
      maxChars: clamp(Math.trunc(Number(tts.maxChars) || DEFAULT_MAX_CHARS), 80, 1200),
      timeoutMs: clamp(Math.trunc(Number(tts.timeoutMs) || DEFAULT_TIMEOUT_MS), 3000, 60000),
      bitrate: clamp(Math.trunc(Number(tts.bitrate) || 64), 32, 128)
    };
  }

  async function listVoices(force = false) {
    if (process.platform !== "win32") return [];
    if (!force && cache.at > 0 && Date.now() - cache.at < VOICE_CACHE_MS) {
      return cache.voices;
    }
    try {
      const { stdout } = await run("powershell.exe", [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy", "Bypass",
        "-File", SAPI_SCRIPT,
        "-List"
      ], { timeoutMs: 10000 });
      cache.voices = parseVoiceList(stdout);
      cache.at = Date.now();
      return cache.voices;
    } catch (error) {
      if (!warned) {
        warned = true;
        log.warn?.(`[tts] não consegui listar as vozes do Windows: ${error.message}`);
      }
      return [];
    }
  }

  async function sapiWav(text, { requestedVoice, speed, current }) {
    const voices = (await listVoices()).filter((voice) => voice.ptBR);
    if (voices.length === 0) {
      throw new TtsError(
        "nenhuma voz do Windows foi encontrada; instale o pacote de idioma Português (Brasil) ou configure o Piper",
        501,
        "no_sapi_voice"
      );
    }

    const requested = String(requestedVoice ?? "").replace(/^sapi:/i, "").trim();
    const explicit = requested
      ? voices.find((voice) => voice.name.toLowerCase() === requested.toLowerCase())
      : null;
    const configured = current.voice
      ? voices.find((voice) => voice.name.toLowerCase() === current.voice.toLowerCase())
      : null;
    if (current.voice && !configured) {
      throw new TtsError(
        "a voz configurada não está instalada no Windows",
        501,
        "voice_not_found"
      );
    }
    const chosen = explicit ?? configured ?? chooseSapiVoice(voices, "");

    if (!chosen) {
      throw new TtsError(
        "nenhuma voz pt-BR está instalada no Windows; instale o pacote de idioma Português (Brasil) ou configure o Piper",
        501,
        "no_ptbr_voice"
      );
    }
    if (!chosen.ptBR && !explicit && !configured) {
      throw new TtsError("a voz escolhida não é pt-BR", 501, "no_ptbr_voice");
    }

    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "orbe-tts-"));
    const textPath = path.join(dir, "text.txt");
    const outPath = path.join(dir, "speech.wav");
    try {
      await fs.writeFile(textPath, text, "utf8");
      const rate = clamp(Math.round((speed - 1) * 10), -10, 10);
      await run("powershell.exe", [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy", "Bypass",
        "-File", SAPI_SCRIPT,
        "-TextPath", textPath,
        "-OutPath", outPath,
        "-Voice", chosen.name,
        "-Rate", String(rate)
      ], { timeoutMs: current.timeoutMs });

      const wav = await fs.readFile(outPath);
      if (wav.length > MAX_WAV_BYTES) {
        throw new TtsError("o WAV gerado é grande demais", 502, "wav_too_large");
      }
      return { wav, voice: chosen.name, engine: "sapi" };
    } finally {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }

  async function piperWav(text, { speed, current }) {
    if (!current.piperPath || !current.voicePath) {
      throw new TtsError(
        "o Piper não está configurado; informe TTS_PIPER_PATH e TTS_VOICE_PATH",
        501,
        "piper_missing"
      );
    }
    try {
      await fs.access(current.piperPath);
      await fs.access(current.voicePath);
    } catch {
      throw new TtsError("o executável ou a voz do Piper não foi encontrado", 501, "piper_missing");
    }

    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "orbe-tts-"));
    const outPath = path.join(dir, "speech.wav");
    try {
      const args = ["--model", current.voicePath, "--output_file", outPath];
      if (current.espeakData) args.push("--espeak_data", current.espeakData);
      args.push("--length_scale", clamp(1 / speed, 0.5, 2).toFixed(3));
      await run(current.piperPath, args, { input: text, timeoutMs: current.timeoutMs });

      const wav = await fs.readFile(outPath);
      if (wav.length > MAX_WAV_BYTES) {
        throw new TtsError("o WAV gerado é grande demais", 502, "wav_too_large");
      }
      return { wav, voice: path.basename(current.voicePath), engine: "piper" };
    } finally {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }

  async function status() {
    const current = settings();
    const voices = current.enabled && (current.engine === "auto" || current.engine === "sapi")
      ? (await listVoices()).filter((voice) => voice.ptBR)
      : [];
    const configured = current.voice
      ? voices.find((voice) => voice.name.toLowerCase() === current.voice.toLowerCase())
      : null;
    const selected = current.voice ? configured : chooseSapiVoice(voices, "");
    const piperConfigured = Boolean(current.piperPath && current.voicePath);
    let engine = current.engine;
    if (engine === "auto") {
      engine = selected ? "sapi" : piperConfigured ? "piper" : "none";
    }
    const available = current.enabled && (
      engine === "sapi" ? Boolean(selected)
        : engine === "piper" ? piperConfigured
          : false
    );
    const voice = engine === "sapi"
      ? selected?.name ?? ""
      : engine === "piper"
        ? path.basename(current.voicePath)
        : "";
    const reason = !current.enabled
      ? "disabled"
      : available
        ? "ready"
        : engine === "piper"
          ? "piper_missing"
          : current.voice && !selected
            ? "voice_not_found"
            : "no_voice";

    return {
      enabled: current.enabled,
      engine,
      enginePreference: current.engine,
      available,
      reason,
      voice,
      voices,
      piper: {
        configured: piperConfigured,
        voice: current.voicePath ? path.basename(current.voicePath) : ""
      },
      format: "mp3",
      maxChars: current.maxChars,
      bitrate: current.bitrate,
      platform: process.platform
    };
  }

  async function speak(value, { voiceIds = [], speed = 1 } = {}) {
    const current = settings();
    if (!current.enabled) {
      throw new TtsError("o TTS local está desativado nas configurações", 501, "disabled");
    }

    const text = cleanText(value, current.maxChars);
    if (!text) {
      throw new TtsError("o texto da fala está vazio", 400, "empty_text");
    }

    const requestedVoice = Array.isArray(voiceIds)
      ? String(voiceIds[0] ?? "").trim()
      : "";
    const normalizedSpeed = normalizeSpeed(speed);
    const attempts = [];

    if (current.engine === "sapi" || current.engine === "auto") {
      try {
        const result = await sapiWav(text, {
          requestedVoice,
          speed: normalizedSpeed,
          current
        });
        return await finish(result, current);
      } catch (error) {
        attempts.push(error);
        if (current.engine === "sapi") throw error;
      }
    }

    if (current.engine === "piper" || current.engine === "auto") {
      try {
        const result = await piperWav(text, { speed: normalizedSpeed, current });
        return await finish(result, current);
      } catch (error) {
        attempts.push(error);
        if (current.engine === "piper") throw error;
      }
    }

    const meaningful = attempts.find((error) => error.status !== 501) ?? attempts[0];
    throw meaningful ?? new TtsError("nenhum mecanismo de voz está disponível", 501, "no_engine");
  }

  async function finish(result, current) {
    const mp3 = await encodeWavToMp3(result.wav, { bitrate: current.bitrate });
    return {
      audio: `data:audio/mpeg;base64,${mp3.buffer.toString("base64")}`,
      mime: "audio/mpeg",
      format: "mp3",
      durationMs: mp3.durationMs,
      bytes: mp3.buffer.length,
      engine: result.engine,
      voice: result.voice
    };
  }

  return {
    status,
    speak,
    listVoices: () => listVoices(true),
    cleanText
  };
}

export const TTS_LIMITS = Object.freeze({
  maxChars: DEFAULT_MAX_CHARS,
  maxMp3Bytes: MAX_MP3_BYTES,
  maxWavBytes: MAX_WAV_BYTES
});
