import fs from "node:fs";
import path from "node:path";

const DEFAULTS = Object.freeze({
  host: "127.0.0.1",
  port: 4316,
  token: "",
  llm: {
    mode: "mock",
    ollamaUrl: "http://127.0.0.1:11434",
    model: "qwen2.5:7b",
    temperature: 0.8,
    timeoutMs: 120000,
    keepAlive: "5m",
    warmup: true,
    // Provedores opcionais. As chaves NÃO ficam aqui: são lidas do
    // secrets.json (ou das variáveis OPENAI_API_KEY, OPENROUTER_API_KEY,
    // GROQ_API_KEY e GEMINI_API_KEY).
    openaiUrl: "https://api.openai.com/v1",
    openaiModel: "gpt-4o-mini",
    geminiUrl: "https://generativelanguage.googleapis.com/v1beta",
    // Alias do Flash mais recente com camada gratuita. O Gemini 2.0 foi
    // aposentado em 2026 e não funciona em projetos novos.
    geminiModel: "gemini-flash-latest"
  },
  tts: {
    // A voz padrão usa o SAPI do Windows (local e offline). O Piper é
    // opcional e só entra quando o usuário informa o executável e a voz.
    enabled: true,
    engine: "auto",
    voice: "",
    piperPath: "",
    voicePath: "",
    espeakData: "",
    maxChars: 600,
    timeoutMs: 20000,
    bitrate: 64
  },
  dataDir: "data",
  responseTtlMs: 60000,
  maxBodyBytes: 1024 * 1024,
  debug: false
});

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function merge(base, extra) {
  if (!isObject(base)) return extra;
  if (!isObject(extra)) return base;
  const out = { ...base };
  for (const [key, value] of Object.entries(extra)) {
    out[key] = isObject(value) && isObject(base[key]) ? merge(base[key], value) : value;
  }
  return out;
}

export function loadConfig(env = process.env, cwd = process.cwd()) {
  const file = path.join(cwd, "config.json");
  let fromFile = {};
  if (fs.existsSync(file)) {
    try {
      fromFile = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (error) {
      throw new Error(`config.json inválido: ${error.message}`);
    }
  }

  const config = merge(DEFAULTS, fromFile);
  if (env.GATEWAY_HOST) config.host = env.GATEWAY_HOST;
  if (env.GATEWAY_PORT) config.port = Number(env.GATEWAY_PORT);
  if (env.GATEWAY_TOKEN) config.token = env.GATEWAY_TOKEN;
  if (env.LLM_MODE) config.llm.mode = env.LLM_MODE;
  if (env.OLLAMA_URL) config.llm.ollamaUrl = env.OLLAMA_URL;
  if (env.OLLAMA_MODEL) config.llm.model = env.OLLAMA_MODEL;
  if (env.OLLAMA_TEMPERATURE) config.llm.temperature = Number(env.OLLAMA_TEMPERATURE);
  if (env.OLLAMA_KEEP_ALIVE) config.llm.keepAlive = env.OLLAMA_KEEP_ALIVE;
  if (env.OLLAMA_WARMUP) config.llm.warmup = !/^(0|false|no)$/i.test(env.OLLAMA_WARMUP);
  if (env.OPENAI_URL) config.llm.openaiUrl = env.OPENAI_URL;
  if (env.OPENAI_MODEL) config.llm.openaiModel = env.OPENAI_MODEL;
  if (env.GEMINI_URL) config.llm.geminiUrl = env.GEMINI_URL;
  if (env.GEMINI_MODEL) config.llm.geminiModel = env.GEMINI_MODEL;
  if (env.GATEWAY_DATA_DIR) config.dataDir = env.GATEWAY_DATA_DIR;
  if (env.TTS_ENABLED) config.tts.enabled = env.TTS_ENABLED === "1" || env.TTS_ENABLED === "true";
  if (env.TTS_ENGINE) config.tts.engine = String(env.TTS_ENGINE).toLowerCase();
  if (env.TTS_VOICE) config.tts.voice = env.TTS_VOICE;
  if (env.TTS_PIPER_PATH) config.tts.piperPath = env.TTS_PIPER_PATH;
  if (env.TTS_VOICE_PATH) config.tts.voicePath = env.TTS_VOICE_PATH;
  if (env.TTS_ESPEAK_DATA) config.tts.espeakData = env.TTS_ESPEAK_DATA;
  if (env.TTS_MAX_CHARS) config.tts.maxChars = Number(env.TTS_MAX_CHARS);
  if (env.TTS_TIMEOUT_MS) config.tts.timeoutMs = Number(env.TTS_TIMEOUT_MS);
  if (env.TTS_BITRATE) config.tts.bitrate = Number(env.TTS_BITRATE);
  if (env.RESPONSE_TTL_MS) config.responseTtlMs = Number(env.RESPONSE_TTL_MS);
  if (env.MAX_BODY_BYTES) config.maxBodyBytes = Number(env.MAX_BODY_BYTES);
  if (env.GATEWAY_DEBUG) config.debug = env.GATEWAY_DEBUG === "1" || env.GATEWAY_DEBUG === "true";

  config.llm.mode = String(config.llm.mode ?? "mock").toLowerCase();
  if (!["auto", "sapi", "piper", "none"].includes(config.tts.engine)) {
    config.tts.engine = "auto";
  }

  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
    throw new Error(`porta inválida: ${config.port}`);
  }
  return config;
}
