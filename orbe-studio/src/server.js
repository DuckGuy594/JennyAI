import { timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { CLOUD_PRESETS, SECRET_PROVIDERS, matchCloudPreset, providerLabel } from "../app/ui/providers.js";
import { AgentStore } from "./agents.js";
import { BACKUP_MAX_BYTES, createBackup, hasRestoreSections, mergeBackupForRestore, normalizeRestoreSections, summarizeBackup, validateBackup } from "./backup.js";
import { COMMUNITY_FORMAT, COMMUNITY_NOTES_MAX, COMMUNITY_NOTES_MIN, COMMUNITY_NOTICE_VERSION, COMMUNITY_SCHEMA_VERSION, CommunityStore } from "./community.js";
import { AutoBackupStore, autoBackupCreatedAt } from "./auto-backup.js";
import { buildStreamLine, normalizeModelOutput, withAnimationFallback } from "./protocol.js";
import { createLlm, inspectPrompt } from "./llm.js";
import { libraryPayload } from "./library.js";
import { MetricsStore, METRICS_SCHEMA_VERSION, hardwareInfo, hardwareInfoAsync, processMemory } from "./metrics.js";
import { OllamaManager, cleanModelName, normalizeOllamaModels } from "./ollama.js";
import { PackError, PACK_FORMAT, PACK_KINDS, PACK_LANGUAGES, PACK_MEDIA_TYPES, PACK_SCHEMA_VERSION, PackStore, validatePack } from "./packs.js";
import { AGE_NOTICE_VERSION, ProfileStore } from "./profiles.js";
import { presetList, resolveLlmSettings } from "./presets.js";
import { SecretsStore } from "./secrets.js";
import { checkRequestSource } from "./security.js";
import { ToolCatalog } from "./tools.js";
import { generateToken, removeGatewayToken, writeGatewayToken } from "./token.js";
import { createTts } from "./tts.js";

export const GATEWAY_VERSION = "1.1.0";

const HEARTBEAT_MS = 15000;
const MAX_LOG_ENTRIES = 120;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2"
};

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=(), midi=()"
};

const STREAM_HEADERS = {
  ...SECURITY_HEADERS,
  "content-type": "application/x-ndjson; charset=utf-8",
  "cache-control": "no-cache, no-transform",
  "x-accel-buffering": "no"
};

const UI_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "connect-src 'self' data: blob:",
  "font-src 'self'",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join("; ");

function sendJson(res, status, body, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
    "cache-control": "no-store",
    ...extraHeaders
  });
  res.end(payload);
}

function methodNotAllowed(res, allow) {
  sendJson(res, 405, { message: `use ${allow}` }, { allow });
}

function sendAttachment(res, filename, body) {
  const payload = String(body);
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    "content-type": "application/json; charset=utf-8",
    "content-disposition": `attachment; filename="${filename}"`,
    "content-length": Buffer.byteLength(payload),
    "cache-control": "no-store"
  });
  res.end(payload);
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function fileSize(file) {
  try {
    return fs.statSync(file).size;
  } catch {
    return 0;
  }
}

/** Remove o caminho do usuário de relatórios e logs. */
function redactPath(value) {
  let text = String(value ?? "");
  const home = os.homedir();
  if (home) text = text.split(home).join("~");
  return text.replace(/[A-Za-z]:\\Users\\[^\\]+/g, "%USERPROFILE%");
}

/** Remove chaves, tokens e credenciais de textos livres e URLs. */
function redactText(value) {
  return String(value ?? "")
    .replace(/([?&](?:key|token|api[_-]?key|access_token)=)[^&\s]+/gi, "$1[redacted]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(/\b(api[_-]?key|authorization|token|secret|password)\b(\s*[=:]\s*)[^\s,;"']+/gi, "$1$2[redacted]");
}

function backupStamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];

    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (tooLarge) return reject(httpError(413, `corpo maior que ${limit} bytes`));
      if (chunks.length === 0) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
          return reject(httpError(400, "o corpo JSON precisa ser um objeto"));
        }
        resolve(parsed);
      } catch {
        reject(httpError(400, "corpo JSON inválido"));
      }
    });

    req.on("error", reject);
  });
}

/** Converte /v1/npc/games/{game}/npcs/... em uma rota interna. */
export function parseRoute(pathname) {
  let parts;
  try {
    parts = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }

  if (parts[0] !== "v1") return null;

  if (parts[1] === "npc" && parts[2] === "games" && parts[4] === "npcs") {
    const game = parts[3];
    if (!game) return null;
    if (parts.length === 6 && parts[5] === "spawn") return { kind: "spawn", game };
    if (parts.length === 6 && parts[5] === "responses") return { kind: "responses", game };
    if (parts.length === 7 && parts[6] === "chat") return { kind: "chat", game, npc: parts[5] };
    if (parts.length === 7 && parts[6] === "kill") return { kind: "kill", game, npc: parts[5] };
    return null;
  }

  if (parts[1] === "tts" && parts[2] === "speak" && parts.length === 3) {
    return { kind: "tts" };
  }

  return null;
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left ?? ""));
  const b = Buffer.from(String(right ?? ""));
  return a.length === b.length && timingSafeEqual(a, b);
}

function isAuthorized(req, config) {
  if (!config.token) return true;
  const gameKey = req.headers["player2-game-key"];
  if (typeof gameKey === "string" && safeEqual(gameKey, config.token)) return true;
  const authorization = req.headers.authorization;
  if (typeof authorization === "string" && authorization.startsWith("Bearer ")) {
    return safeEqual(authorization.slice(7), config.token);
  }
  return false;
}

function tokenState(config) {
  const token = String(config.token ?? "");
  return {
    token,
    tokenConfigured: Boolean(token),
    tokenManaged: Boolean(config.tokenManaged),
    tokenSource: config.tokenSource ?? (token ? "config" : "none")
  };
}

/** O token definido em config.json/GATEWAY_TOKEN não é alterado pela interface. */
function tokenLocked(config) {
  return config.tokenSource === "config" || (Boolean(config.token) && !config.tokenManaged);
}

function normalizeModels(models) {
  return normalizeOllamaModels(models);
}

/**
 * Cria o servidor HTTP do gateway. As rotas /v1 imitam o contrato usado pelo
 * JennyAI; as rotas /api alimentam a interface local. Nenhum código ou dado
 * do Player2 é necessário.
 */
export function createGateway(config, options = {}) {
  const log = options.log ?? console;
  const store = options.store ?? new AgentStore();
  const dataDir = path.resolve(options.dataDir ?? config.dataDir ?? "data");
  const profileStore = options.profileStore ?? new ProfileStore(dataDir, log);
  const packStore = options.packStore ?? new PackStore(dataDir, log);
  const communityStore = options.communityStore ?? new CommunityStore(dataDir, log);
  const autoBackupStore = options.autoBackupStore ?? new AutoBackupStore(dataDir, {
    appVersion: GATEWAY_VERSION,
    log
  });
  // O endereço salvo nos perfis decide para qual provedor a chave antiga
  // (formato v1, uma única "openai") deve migrar.
  const initialSettings = profileStore.getSettings();
  const secrets = options.secrets ?? new SecretsStore(dataDir, log, options.env ?? process.env, {
    crypto: options.secretCrypto,
    openaiUrl: initialSettings.openaiUrl || config.llm.openaiUrl
  });
  const uiDir = path.resolve(options.uiDir ?? fileURLToPath(new URL("../app/ui/", import.meta.url)));
  const catalogDir = path.resolve(options.catalogDir ?? fileURLToPath(new URL("../app/catalog/", import.meta.url)));
  const toolCatalog = options.toolCatalog ?? new ToolCatalog(catalogDir, { packStore, log });
  const metrics = options.metrics ?? new MetricsStore();
  const subscribers = new Map();
  const pending = [];
  const queues = new Map();
  const pendingMessages = new Map();
  const logs = [];
  const startedAt = Date.now();
  const clientState = {
    lastSeenAt: null,
    lastRoute: "",
    lastGame: "",
    lastUserAgent: "",
    requests: 0
  };
  const updateCheckUrl = options.updateCheckUrl
    ?? "https://api.github.com/repos/DuckGuy594/JennyAI/releases/latest";
  let updateCache = { at: 0, value: null };

  // Guarda os padrões do config.json para quando a interface limpar um campo.
  const llmDefaults = { ...config.llm };

  /** Provedor de chave correspondente ao endereço OpenAI-compatível ativo. */
  function openAiSecretProvider() {
    return matchCloudPreset(config.llm.openaiUrl || llmDefaults.openaiUrl || "");
  }

  function applySettingsToConfig(settings) {
    config.llm.model = settings.defaultModel || llmDefaults.model;
    config.llm.openaiUrl = settings.openaiUrl || llmDefaults.openaiUrl;
    config.llm.openaiModel = settings.openaiModel || llmDefaults.openaiModel;
    config.llm.geminiUrl = settings.geminiUrl || llmDefaults.geminiUrl;
    config.llm.geminiModel = settings.geminiModel || llmDefaults.geminiModel;
    // Vazio = segue o keep_alive do preset. Preenchido = escolha explícita
    // feita no gerenciador do Ollama.
    config.llm.keepAliveOverride = settings.ollamaKeepAlive || "";
    if (typeof settings.ttsEnabled === "boolean") config.tts.enabled = settings.ttsEnabled;
    if (settings.ttsEngine) config.tts.engine = settings.ttsEngine;
    if (typeof settings.ttsVoice === "string") config.tts.voice = settings.ttsVoice;
  }

  if (initialSettings.llmMode) config.llm.mode = initialSettings.llmMode;
  applySettingsToConfig(initialSettings);

  let llm = options.llm ?? createLlm(config, log, secrets);
  const tts = options.tts ?? createTts(config, log);

  const ollamaUrl = String(config.llm?.ollamaUrl || "http://127.0.0.1:11434").replace(/\/+$/, "");
  const ollamaManager = options.ollamaManager ?? new OllamaManager({
    url: ollamaUrl,
    log,
    env: options.env ?? process.env
  });
  let ollamaCache = { at: 0, value: null };
  const cloudCache = new Map();

  function logEvent(level, message) {
    const entry = { at: Date.now(), level, message };
    logs.push(entry);
    if (logs.length > MAX_LOG_ENTRIES) logs.splice(0, logs.length - MAX_LOG_ENTRIES);
    if (level === "error") log.error?.(`[gateway] ${message}`);
    else if (level === "warn") log.warn?.(`[gateway] ${message}`);
    else log.info?.(`[gateway] ${message}`);
  }

  /** Registra a última chamada feita pelo addon, para o painel de conexão. */
  function touchClient(req, route, game = "") {
    clientState.lastSeenAt = Date.now();
    clientState.lastRoute = route;
    clientState.lastGame = game || "";
    clientState.lastUserAgent = String(req.headers["user-agent"] ?? "").slice(0, 200);
    clientState.requests += 1;
  }

  // Mantém os agentes em memória alinhados ao perfil. O prompt só é trocado
  // quando um pacote com persona é aplicado ou revertido; assim as regras de
  // ferramentas e o restante do prompt do jogo continuam intactos.
  function syncProfileAgents(profile, { prompt = false } = {}) {
    for (const agent of store.list()) {
      if (agent.profileId !== profile.id) continue;
      agent.model = profile.model;
      agent.preset = profile.preset;
      agent.overrides = { ...profile.overrides };
      agent.memory = profile.memory?.summary ?? "";
      if (prompt) agent.systemPrompt = profileStore.promptFor(profile.id);
    }
  }

  async function loadOllama(force = false) {
    if (!force && ollamaCache.value && Date.now() - ollamaCache.at < 3000) {
      return ollamaCache.value;
    }
    try {
      const response = await fetch(`${ollamaUrl}/api/tags`, {
        signal: AbortSignal.timeout(2500)
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const value = {
        online: true,
        url: ollamaUrl,
        error: "",
        models: normalizeModels(data?.models)
      };
      ollamaCache = { at: Date.now(), value };
      return value;
    } catch (error) {
      const timedOut = error?.name === "TimeoutError";
      const unreachable = timedOut || /fetch failed|ECONNREFUSED|ENOTFOUND/i.test(String(error?.message ?? ""));
      const value = {
        online: false,
        url: ollamaUrl,
        error: timedOut
          ? "O Ollama não respondeu a tempo."
          : unreachable
            ? "Não consegui conectar ao Ollama. Verifique se ele está aberto."
            : `Ollama indisponível: ${error.message}`,
        models: []
      };
      ollamaCache = { at: Date.now(), value };
      return value;
    }
  }

  function providerError(label, error) {
    const message = String(error?.message ?? "");
    const timedOut = error?.name === "TimeoutError" || /timeout/i.test(message);
    const unreachable = timedOut || /fetch failed|ECONNREFUSED|ENOTFOUND/i.test(message);
    if (timedOut) return `${label} não respondeu a tempo.`;
    if (/HTTP 401|HTTP 403/.test(message)) {
      return `Chave da API recusada pelo ${label}. Confira a chave e as permissões.`;
    }
    if (/HTTP 404/.test(message)) {
      return `Endpoint não encontrado no ${label}. Confira o endereço base.`;
    }
    if (unreachable) {
      return `Não consegui conectar ao ${label}. Verifique a internet e o endereço.`;
    }
    return `${label} indisponível: ${message}`;
  }

  async function loadOpenAiModels(force = false) {
    const url = String(config.llm.openaiUrl || llmDefaults.openaiUrl || "").replace(/\/+$/, "");
    const secretProvider = openAiSecretProvider();
    const key = secrets.get(secretProvider);
    const cacheKey = `openai:${secretProvider}:${url}:${key ? "key" : "nokey"}`;
    const cached = cloudCache.get(cacheKey);
    if (!force && cached && Date.now() - cached.at < 5000) return cached.value;

    const base = {
      provider: "openai",
      providerKey: secretProvider,
      url,
      model: config.llm.openaiModel || llmDefaults.openaiModel,
      configured: Boolean(key),
      models: []
    };

    // Serviços de nuvem exigem chave; só o atalho Personalizado aceita
    // servidores locais sem autenticação.
    if (!key && secretProvider !== "custom") {
      const value = {
        ...base,
        online: false,
        error: `Chave da API do ${providerLabel(secretProvider)} não configurada.`,
        models: []
      };
      cloudCache.set(cacheKey, { at: Date.now(), value });
      return value;
    }

    try {
      const headers = {};
      if (key) headers.authorization = `Bearer ${key}`;
      const response = await fetch(`${url}/models`, {
        headers,
        signal: AbortSignal.timeout(6000)
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error(`HTTP ${response.status}${detail ? `: ${detail.slice(0, 160)}` : ""}`);
      }
      const data = await response.json();
      const models = (Array.isArray(data?.data) ? data.data : [])
        .map((model) => {
          const promptPrice = Number(model?.pricing?.prompt);
          const completionPrice = Number(model?.pricing?.completion);
          return {
            name: String(model?.id ?? model?.name ?? ""),
            size: 0,
            modifiedAt: model?.created ?? null,
            parameterSize: "",
            quantization: "",
            family: "",
            // O OpenRouter informa o preço por token; zero nos dois lados
            // identifica os modelos da camada gratuita.
            free: Number.isFinite(promptPrice)
              && Number.isFinite(completionPrice)
              && promptPrice === 0
              && completionPrice === 0
          };
        })
        .filter((model) => model.name)
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
      const value = { ...base, online: true, error: "", models };
      cloudCache.set(cacheKey, { at: Date.now(), value });
      return value;
    } catch (error) {
      const value = {
        ...base,
        online: false,
        error: providerError("OpenAI-compatível", error),
        models: []
      };
      cloudCache.set(cacheKey, { at: Date.now(), value });
      return value;
    }
  }

  async function loadGeminiModels(force = false) {
    const url = String(config.llm.geminiUrl || llmDefaults.geminiUrl || "").replace(/\/+$/, "");
    const key = secrets.get("gemini");
    const cacheKey = `gemini:${url}:${key ? "key" : "nokey"}`;
    const cached = cloudCache.get(cacheKey);
    if (!force && cached && Date.now() - cached.at < 5000) return cached.value;

    const base = {
      provider: "gemini",
      url,
      model: config.llm.geminiModel || llmDefaults.geminiModel,
      configured: Boolean(key),
      models: []
    };

    if (!key) {
      const value = {
        ...base,
        online: false,
        error: "Chave da API do Gemini não configurada.",
        models: []
      };
      cloudCache.set(cacheKey, { at: Date.now(), value });
      return value;
    }

    try {
      const response = await fetch(`${url}/models?pageSize=1000`, {
        headers: { "x-goog-api-key": key },
        signal: AbortSignal.timeout(6000)
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error(`HTTP ${response.status}${detail ? `: ${detail.slice(0, 160)}` : ""}`);
      }
      const data = await response.json();
      const models = (Array.isArray(data?.models) ? data.models : [])
        .filter((model) => {
          const methods = model?.supportedGenerationMethods;
          return !Array.isArray(methods) || methods.includes("generateContent");
        })
        .map((model) => ({
          name: String(model?.name ?? "").replace(/^models\//i, ""),
          size: 0,
          modifiedAt: null,
          parameterSize: "",
          quantization: "",
          family: ""
        }))
        .filter((model) => model.name)
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
      const value = { ...base, online: true, error: "", models };
      cloudCache.set(cacheKey, { at: Date.now(), value });
      return value;
    } catch (error) {
      const value = {
        ...base,
        online: false,
        error: providerError("Gemini", error),
        models: []
      };
      cloudCache.set(cacheKey, { at: Date.now(), value });
      return value;
    }
  }

  async function loadActiveProvider(force = false) {
    const mode = String(config.llm.mode ?? "mock");
    if (mode === "openai") return loadOpenAiModels(force);
    if (mode === "gemini") return loadGeminiModels(force);
    if (mode === "ollama") {
      const ollama = await loadOllama(force);
      return {
        provider: "ollama",
        configured: true,
        model: config.llm.model,
        ...ollama
      };
    }
    return {
      provider: "mock",
      online: false,
      url: "",
      configured: false,
      model: "",
      error: "",
      models: []
    };
  }

  function providerState() {
    const secretProvider = openAiSecretProvider();
    return {
      openai: {
        url: config.llm.openaiUrl || llmDefaults.openaiUrl,
        model: config.llm.openaiModel || llmDefaults.openaiModel,
        defaultUrl: llmDefaults.openaiUrl,
        defaultModel: llmDefaults.openaiModel,
        configured: secrets.has(secretProvider),
        secretProvider,
        secretProviderLabel: providerLabel(secretProvider),
        secretProviders: CLOUD_PRESETS.map((preset) => ({
          id: preset.id,
          label: preset.label,
          configured: secrets.has(preset.id),
          fromEnvironment: secrets.fromEnvironment(preset.id)
        }))
      },
      gemini: {
        url: config.llm.geminiUrl || llmDefaults.geminiUrl,
        model: config.llm.geminiModel || llmDefaults.geminiModel,
        defaultUrl: llmDefaults.geminiUrl,
        defaultModel: llmDefaults.geminiModel,
        configured: secrets.has("gemini"),
        secretProvider: "gemini",
        secretProviderLabel: "Gemini",
        secretProviders: [{
          id: "gemini",
          label: "Gemini",
          configured: secrets.has("gemini"),
          fromEnvironment: secrets.fromEnvironment("gemini")
        }]
      }
    };
  }

  function currentProviderModel() {
    const mode = String(config.llm.mode ?? "mock");
    if (mode === "openai") return config.llm.openaiModel || "";
    if (mode === "gemini") return config.llm.geminiModel || "";
    return config.llm.model || "";
  }

  function metricModel(stats) {
    if (config.llm.mode === "mock") return "mock";
    return stats?.model || currentProviderModel() || "";
  }

  function activeAgents() {
    return store.list().map((agent) => ({
      id: agent.id,
      name: agent.name,
      profileId: agent.profileId,
      model: agent.model || currentProviderModel(),
      preset: agent.preset || "balanced",
      createdAt: agent.createdAt
    }));
  }

  function statusPayload(provider, autoBackup = null) {
    const ollama = provider.provider === "ollama"
      ? provider
      : (ollamaCache.value ?? { online: false, url: ollamaUrl, error: "", models: [] });
    return {
      gateway: {
        version: GATEWAY_VERSION,
        mode: config.llm.mode,
        host: config.host,
        port: config.port,
        ...tokenState(config),
        uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
        agents: store.list().length,
        streams: subscribers.size,
        pending: pending.length
      },
      provider: {
        mode: config.llm.mode,
        name: provider.provider,
        online: provider.online,
        url: provider.url,
        model: provider.model || currentProviderModel(),
        modelCount: provider.models.length,
        configured: provider.configured,
        error: provider.error
      },
      // Mantido para clientes antigos da interface; o campo principal é "provider".
      ollama: {
        online: ollama.online,
        url: ollama.url,
        modelCount: ollama.models?.length ?? 0,
        error: ollama.error
      },
      secrets: secrets.publicState(),
      secretEncryption: secrets.encryptionState(),
      providers: providerState(),
      activeAgents: activeAgents(),
      profiles: profileStore.list().length,
      settings: profileStore.getSettings(),
      autoBackup,
      dataDir: profileStore.dataDir,
      presets: presetList(),
      client: { ...clientState },
      tts: {
        enabled: config.tts.enabled !== false,
        engine: config.tts.engine ?? "auto",
        voice: config.tts.voice || "",
        format: "mp3"
      }
    };
  }

  function compareVersions(a, b) {
    const left = String(a ?? "").split(".").map((part) => Number(part) || 0);
    const right = String(b ?? "").split(".").map((part) => Number(part) || 0);
    for (let index = 0; index < 3; index += 1) {
      const diff = (left[index] ?? 0) - (right[index] ?? 0);
      if (diff !== 0) return diff > 0 ? 1 : -1;
    }
    return 0;
  }

  function parseReleaseAppVersion(release) {
    const text = `${release?.name ?? ""}\n${release?.body ?? ""}`;
    const match = text.match(/Orbe Studio\s+(\d+\.\d+\.\d+)/i);
    return match ? match[1] : null;
  }

  async function checkForUpdate(force = false) {
    if (!force && updateCache.value && Date.now() - updateCache.at < 10 * 60 * 1000) {
      return updateCache.value;
    }
    const value = {
      ok: false,
      currentVersion: GATEWAY_VERSION,
      latest: null,
      updateAvailable: false,
      error: ""
    };
    try {
      const response = await fetch(updateCheckUrl, {
        headers: {
          accept: "application/vnd.github+json",
          "user-agent": `Orbe-Studio/${GATEWAY_VERSION}`
        },
        signal: AbortSignal.timeout(options.updateCheckTimeoutMs ?? 6000)
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const release = await response.json();
      const appVersion = parseReleaseAppVersion(release);
      value.ok = true;
      value.latest = {
        tag: String(release.tag_name ?? ""),
        name: String(release.name ?? ""),
        url: String(release.html_url ?? ""),
        publishedAt: release.published_at ?? null,
        appVersion,
        notes: String(release.body ?? "").slice(0, 6000)
      };
      value.updateAvailable = Boolean(appVersion && compareVersions(appVersion, GATEWAY_VERSION) > 0);
    } catch (error) {
      value.error = error?.name === "TimeoutError"
        ? "A verificação demorou demais."
        : `Não consegui verificar atualizações: ${error.message}`;
    }
    updateCache = { at: Date.now(), value };
    return value;
  }

  async function connectionTestPayload() {
    const started = Date.now();
    const mode = config.llm.mode;
    if (mode === "mock") {
      return {
        ok: true,
        mode,
        provider: "mock",
        online: true,
        configured: true,
        model: "",
        modelInstalled: true,
        elapsedMs: 0,
        error: "",
        client: { ...clientState }
      };
    }
    const provider = await loadActiveProvider(true);
    const model = provider.model || currentProviderModel();
    const models = Array.isArray(provider.models) ? provider.models : [];
    const modelInstalled = provider.provider === "ollama"
      ? Boolean(model) && models.some((entry) => entry.name === model || entry.name === `${model}:latest`)
      : Boolean(provider.configured);
    return {
      ok: Boolean(provider.online) && (provider.provider !== "ollama" || modelInstalled),
      mode,
      provider: provider.provider,
      online: Boolean(provider.online),
      configured: Boolean(provider.configured),
      url: provider.url,
      model,
      modelInstalled,
      modelCount: models.length,
      elapsedMs: Date.now() - started,
      error: provider.error ?? "",
      client: { ...clientState }
    };
  }

  async function metricsPayload() {
    const hardware = await hardwareInfoAsync();
    return {
      format: "orbe-metrics",
      schemaVersion: METRICS_SCHEMA_VERSION,
      samples: metrics.list(),
      summary: metrics.summary(),
      recommendation: metrics.recommendation(hardware),
      hardware,
      memory: processMemory()
    };
  }

  function diagnosticsPayload(provider) {
    const settings = profileStore.getSettings();
    const packStats = packStore.stats();
    const encryption = secrets.encryptionState();
    return {
      format: "orbe-diagnostics",
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      app: {
        version: GATEWAY_VERSION,
        mode: config.llm.mode,
        electron: process.versions.electron ?? null,
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        release: os.release(),
        totalMemoryMb: Math.round(os.totalmem() / (1024 * 1024)),
        freeMemoryMb: Math.round(os.freemem() / (1024 * 1024)),
        startedAt: new Date(startedAt).toISOString()
      },
      gateway: {
        host: config.host,
        port: config.port,
        tokenConfigured: Boolean(config.token),
        uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
        agents: store.list().length,
        streams: subscribers.size,
        pending: pending.length,
        dataDir: redactPath(dataDir)
      },
      provider: {
        mode: config.llm.mode,
        name: provider.provider,
        online: provider.online,
        url: redactText(provider.url),
        model: provider.model || currentProviderModel(),
        configured: provider.configured,
        error: redactText(provider.error)
      },
      ollama: {
        online: provider.provider === "ollama" ? provider.online : Boolean(ollamaCache.value?.online),
        url: redactText(ollamaUrl),
        modelCount: provider.provider === "ollama"
          ? provider.models.length
          : (ollamaCache.value?.models?.length ?? 0),
        error: redactText(provider.provider === "ollama" ? provider.error : ollamaCache.value?.error ?? "")
      },
      secrets: {
        ...secrets.publicState(),
        encryption
      },
      storage: {
        profiles: profileStore.list().length,
        historyMessages: profileStore.totalHistory(),
        memoryTurns: profileStore.list().reduce((total, profile) => total + (profile.memory?.turns ?? 0), 0),
        packs: packStats,
        files: {
          profilesBytes: fileSize(profileStore.file),
          secretsBytes: fileSize(secrets.file),
          dataDir: redactPath(dataDir)
        }
      },
      settings: {
        language: settings.language,
        llmMode: settings.llmMode,
        defaultModel: settings.defaultModel,
        defaultPreset: settings.defaultPreset,
        ttsEnabled: settings.ttsEnabled,
        ttsEngine: settings.ttsEngine,
        ttsVoice: settings.ttsVoice,
        ageNoticeAccepted: settings.ageNoticeAccepted,
        ageNoticeVersion: settings.ageNoticeVersion,
        ageNoticeCurrentVersion: AGE_NOTICE_VERSION,
        ageNoticeAcceptedAt: settings.ageNoticeAcceptedAt
      },
      tts: {
        enabled: config.tts.enabled !== false,
        engine: config.tts.engine ?? "auto",
        voice: config.tts.voice || "",
        piperConfigured: Boolean(config.tts.piperPath && config.tts.voicePath),
        piperBinary: config.tts.piperPath ? path.basename(config.tts.piperPath) : "",
        voiceModel: config.tts.voicePath ? path.basename(config.tts.voicePath) : "",
        format: "mp3",
        maxChars: config.tts.maxChars,
        bitrate: config.tts.bitrate
      },
      performance: {
        summary: metrics.summary(),
        recommendation: metrics.recommendation(hardwareInfo()),
        hardware: hardwareInfo(),
        memory: processMemory()
      },
      logs: logs.slice(-40).map((entry) => ({
        at: new Date(entry.at).toISOString(),
        level: entry.level,
        message: redactText(redactPath(entry.message))
      }))
    };
  }

  /**
   * Exportação somente leitura do catálogo. Não inclui texto de conversa,
   * chaves ou caminhos; capas entram apenas como metadado (hasCover), nunca
   * como data URI, para o arquivo continuar pequeno e legível.
   */
  function catalogExportPayload({ library, tools, installedPacks }) {
    const withoutCover = ({ cover, ...pack }) => ({
      ...pack,
      hasCover: Boolean(cover)
    });
    return {
      format: "orbe-catalog",
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      app: {
        version: GATEWAY_VERSION
      },
      library: {
        format: library.format,
        schemaVersion: library.schemaVersion,
        updatedAt: library.updatedAt,
        sfw: library.sfw,
        models: library.models,
        presets: library.presets,
        recommendation: library.recommendation
      },
      tools: {
        format: tools.format,
        schemaVersion: tools.schemaVersion,
        updatedAt: tools.updatedAt,
        stats: tools.stats,
        packs: tools.packs.map(withoutCover)
      },
      installedPacks: installedPacks.map(withoutCover)
    };
  }

  /** Cópia de segurança antes de uma restauração destrutiva. */
  async function writeSafetyBackup() {
    const dir = path.join(dataDir, "backups");
    await fsp.mkdir(dir, { recursive: true });
    const name = `pre-restore-${backupStamp()}.json`;
    const payload = createBackup({
      appVersion: GATEWAY_VERSION,
      profiles: profileStore.exportRaw(),
      packs: packStore.exportAll()
    });
    await fsp.writeFile(path.join(dir, name), `${JSON.stringify(payload, null, 2)}\n`, "utf8");
    return name;
  }

  /**
   * Aceita um backup enviado pela interface ou o nome de um backup automático
   * local. O nome é validado contra o padrão do AutoBackupStore para impedir
   * que a rota leia qualquer arquivo do disco.
   */
  async function loadBackupSource(body) {
    const name = String(body?.name ?? "");
    if (!name) return { ok: true, backup: body?.backup ?? body, name: "" };
    if (name !== path.basename(name) || !autoBackupCreatedAt(name)) {
      return { ok: false, status: 400, message: "nome de backup inválido" };
    }
    const filePath = path.join(autoBackupStore.directory, name);
    let stat;
    try {
      stat = await fsp.stat(filePath);
    } catch {
      return { ok: false, status: 404, message: "backup não encontrado" };
    }
    if (stat.size > BACKUP_MAX_BYTES) {
      return { ok: false, status: 413, message: "backup grande demais" };
    }
    try {
      const text = await fsp.readFile(filePath, "utf8");
      return { ok: true, backup: JSON.parse(text), name };
    } catch (error) {
      return { ok: false, status: 400, message: `não consegui ler o backup: ${error.message}` };
    }
  }

  /** Cria um backup automático se o intervalo passou (ou força pelo botão). */
  async function runAutoBackup(force = false) {
    const result = await autoBackupStore.run({
      profiles: profileStore.exportRaw(),
      packs: packStore.exportAll(),
      settings: profileStore.getSettings(),
      force
    });
    if (result.created) {
      logEvent("info", `Backup automático criado: ${result.file} (${result.status.count} no total).`);
    }
    return result;
  }

  const BACKEND_MODES = new Set(["mock", "ollama", "openai", "gemini"]);

  function setBackend(mode) {
    if (!BACKEND_MODES.has(mode)) throw httpError(400, "backend inválido");
    config.llm.mode = mode;
    if (!options.llm) llm = createLlm(config, log, secrets);
    profileStore.updateSettings({ llmMode: mode });
    ollamaCache = { at: 0, value: null };
    cloudCache.clear();
    logEvent("info", `Backend alterado para ${mode}.`);
  }

  function purgePending() {
    const cutoff = Date.now() - config.responseTtlMs;
    while (pending.length > 0 && pending[0].at < cutoff) pending.shift();
  }

  function deliver(game, line) {
    const payload = `${JSON.stringify(line)}\n`;
    const targets = [...subscribers].filter(([, info]) => info.game === game);
    let delivered = false;

    for (const [res] of targets) {
      if (res.writableEnded || res.destroyed) {
        subscribers.delete(res);
        continue;
      }
      try {
        res.write(payload);
        delivered = true;
      } catch (error) {
        subscribers.delete(res);
        log.warn?.(`[gateway] stream descartado ao entregar resposta: ${error.message}`);
      }
    }

    if (!delivered) {
      pending.push({ game, at: Date.now(), payload });
      purgePending();
    }
  }

  function normalizeQueuedText(text) {
    return String(text ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  }

  function generate(agent, game, body) {
    const senderName = String(body.sender_name ?? "Player").trim() || "Player";
    const userMessage = String(body.sender_message ?? "").trim();
    const gameState = String(body.game_state_info ?? "").trim();
    const messageKey = userMessage
      ? `${agent.id}\n${senderName}\n${normalizeQueuedText(userMessage)}`
      : "";

    if (messageKey) {
      const pendingForAgent = pendingMessages.get(agent.id) ?? new Set();
      if (pendingForAgent.has(messageKey)) {
        if (config.debug) {
          log.info?.(`[gateway] mensagem repetida de ${senderName} ignorada enquanto ${agent.name} responde.`);
        }
        return;
      }
      pendingForAgent.add(messageKey);
      pendingMessages.set(agent.id, pendingForAgent);
      profileStore.remember(agent, "user", `${senderName}: ${userMessage}`);
    }

    const previous = queues.get(agent.id) ?? Promise.resolve();
    const queuedAt = Date.now();
    const job = previous
      .then(async () => {
        const startedAt = Date.now();
        const history = agent.history.slice();
        const raw = await llm.generate({
          agent,
          userMessage,
          gameState,
          senderName,
          history
        });
        const normalized = normalizeModelOutput(raw, agent);
        const { message, command } = withAnimationFallback(normalized, agent, userMessage, { history });
        metrics.record({
          mode: config.llm.mode,
          model: metricModel(raw.stats),
          profileId: agent.profileId,
          source: "game",
          elapsedMs: Date.now() - startedAt,
          queueMs: startedAt - queuedAt,
          stats: raw.stats,
          memory: processMemory()
        });
        profileStore.remember(agent, "assistant", message);
        deliver(game, buildStreamLine(agent, message, command));
        if (config.debug) {
          log.info?.(`[gateway] resposta de ${agent.name}: ${message.length} caracteres, ${command.length} comando(s).`);
        }
      })
      .catch((error) => {
        logEvent("error", `falha ao gerar resposta de ${agent.name}: ${error.message}`);
      })
      .finally(() => {
        if (messageKey) {
          const pendingForAgent = pendingMessages.get(agent.id);
          pendingForAgent?.delete(messageKey);
          if (pendingForAgent && pendingForAgent.size === 0) pendingMessages.delete(agent.id);
        }
        if (queues.get(agent.id) === job) queues.delete(agent.id);
      });

    queues.set(agent.id, job);
  }

  async function serveUi(req, res, pathname) {
    if (req.method !== "GET" && req.method !== "HEAD") return false;

    if (pathname === "/") {
      res.writeHead(302, { ...SECURITY_HEADERS, location: "/ui/" });
      res.end();
      return true;
    }

    if (pathname === "/favicon.ico") {
      res.writeHead(302, { ...SECURITY_HEADERS, location: "/ui/favicon.svg" });
      res.end();
      return true;
    }

    if (pathname !== "/ui" && !pathname.startsWith("/ui/")) return false;

    let relative;
    try {
      relative = decodeURIComponent(pathname.replace(/^\/ui\/?/, ""));
    } catch {
      sendJson(res, 404, { message: "caminho inválido" });
      return true;
    }
    if (!relative || relative.endsWith("/")) relative += "index.html";

    const root = uiDir;
    const file = path.resolve(root, relative);
    if (!file.startsWith(root + path.sep)) {
      sendJson(res, 404, { message: "arquivo não encontrado" });
      return true;
    }

    try {
      const data = await fsp.readFile(file);
      const extension = path.extname(file).toLowerCase();
      const headers = {
        ...SECURITY_HEADERS,
        "content-type": MIME_TYPES[extension] ?? "application/octet-stream",
        "cache-control": "no-store"
      };
      if (extension === ".html") headers["content-security-policy"] = UI_CSP;
      res.writeHead(200, headers);
      res.end(req.method === "HEAD" ? undefined : data);
    } catch {
      sendJson(res, 404, { message: "arquivo não encontrado" });
    }
    return true;
  }

  function testChatError(error) {
    const timedOut = error?.name === "TimeoutError" || /timeout/i.test(String(error?.message));
    return timedOut
      ? "O modelo demorou demais para responder. Tente um modelo menor ou um preset mais econômico."
      : `Não consegui gerar a resposta: ${error?.message ?? "erro desconhecido"}`;
  }

  function writeStreamEvent(res, event) {
    if (res.writableEnded || res.destroyed) return false;
    try {
      res.write(`${JSON.stringify(event)}\n`);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Chat de teste com streaming NDJSON. O endpoint antigo `/api/test-chat`
   * continua respondendo em JSON para quem já o usa.
   */
  async function streamTestChat(req, res, { profileId, agent, message, history, regenerate = false }) {
    const started = Date.now();
    res.writeHead(200, STREAM_HEADERS);

    const controller = new AbortController();
    const abort = () => {
      if (!res.writableEnded) controller.abort();
    };
    res.on("close", abort);
    req.on("aborted", abort);

    const cleanup = () => {
      res.off("close", abort);
      req.off("aborted", abort);
    };

    writeStreamEvent(res, {
      type: "start",
      profileId,
      regenerate,
      at: new Date().toISOString()
    });

    try {
      // Salva a mensagem do jogador antes de gerar: se ele parar, o turno
      // continua no histórico e pode ser regenerado depois.
      if (!regenerate) {
        profileStore.remember(agent, "user", `Você: ${message}`, "test");
      }

      const raw = await llm.stream({
        agent,
        userMessage: message,
        gameState: "Teste local pela interface do Orbe Studio.",
        senderName: "Você",
        history,
        signal: controller.signal,
        onDelta: (text) => writeStreamEvent(res, { type: "delta", text })
      });
      const normalized = normalizeModelOutput(raw, agent);
      const elapsedMs = Date.now() - started;

      metrics.record({
        mode: config.llm.mode,
        model: metricModel(raw.stats),
        profileId,
        source: "test",
        elapsedMs,
        stats: raw.stats,
        memory: processMemory()
      });

      if (regenerate) {
        const replaced = profileStore.replaceLastTestReply(profileId, normalized.message);
        if (!replaced) profileStore.remember(agent, "assistant", normalized.message, "test");
      } else {
        profileStore.remember(agent, "assistant", normalized.message, "test");
      }

      writeStreamEvent(res, {
        type: "done",
        message: normalized.message,
        command: normalized.command,
        stats: raw.stats ?? null,
        elapsedMs,
        profile: profileStore.get(profileId)
      });
      cleanup();
      res.end();
    } catch (error) {
      cleanup();
      const aborted = controller.signal.aborted
        || error?.name === "AbortError"
        || res.destroyed;
      if (aborted) {
        if (!res.writableEnded) res.end();
        return;
      }
      writeStreamEvent(res, { type: "error", message: testChatError(error) });
      if (!res.writableEnded) res.end();
    }
  }

  async function handleApi(req, res, pathname) {
    const method = req.method ?? "GET";
    const parts = pathname.split("/").filter(Boolean);

    // A capa é carregada por <img>, que não envia o header da interface.
    // É somente leitura e não expõe nenhum dado sensível.
    if (parts[1] === "tools" && parts[2] && parts[3] === "cover" && parts.length === 4) {
      if (method !== "GET" && method !== "HEAD") return methodNotAllowed(res, "GET");
      const cover = toolCatalog.cover(decodeURIComponent(parts[2]));
      if (!cover) return sendJson(res, 404, { message: "capa não encontrada" });
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        "content-type": cover.type,
        "content-length": cover.buffer.length,
        "cache-control": "public, max-age=3600"
      });
      res.end(method === "HEAD" ? undefined : cover.buffer);
      return;
    }

    // x-jennyai-ui continua aceito para não quebrar a interface 0.5.0.
    const uiHeader = req.headers["x-orbe-ui"] ?? req.headers["x-jennyai-ui"];
    if (uiHeader !== "1") {
      return sendJson(res, 403, { message: "cabeçalho da interface ausente" });
    }

    if (pathname === "/api/tools") {
      if (method !== "GET") return methodNotAllowed(res, "GET");
      try {
        return sendJson(res, 200, toolCatalog.list());
      } catch (error) {
        logEvent("warn", `catálogo Orbe Tools indisponível: ${error.message}`);
        return sendJson(res, 200, {
          format: "orbe-tools",
          schemaVersion: 1,
          updatedAt: null,
          packs: [],
          stats: { available: 0, installed: 0, updates: 0, personas: 0, prompts: 0, presets: 0 },
          error: "não consegui carregar o catálogo"
        });
      }
    }

    if (pathname === "/api/tools/install") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const body = await readJson(req, config.maxBodyBytes);
      const id = String(body.id ?? "").trim();
      if (!id) return sendJson(res, 400, { message: "id é obrigatório" });
      const pack = toolCatalog.install(id, { replace: Boolean(body.replace) });
      logEvent("info", `Pacote ${pack.id} instalado do Orbe Tools.`);
      return sendJson(res, 201, { pack });
    }

    if (pathname === "/api/community") {
      if (method !== "GET") return methodNotAllowed(res, "GET");
      const submissions = communityStore.list();
      return sendJson(res, 200, {
        format: COMMUNITY_FORMAT,
        schemaVersion: COMMUNITY_SCHEMA_VERSION,
        noticeVersion: COMMUNITY_NOTICE_VERSION,
        notes: {
          min: COMMUNITY_NOTES_MIN,
          max: COMMUNITY_NOTES_MAX
        },
        submissions,
        stats: communityStore.stats()
      });
    }

    if (pathname === "/api/community/submissions") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const body = await readJson(req, config.maxBodyBytes);
      const packId = String(body.packId ?? "").trim();
      if (!packId) return sendJson(res, 400, { message: "packId é obrigatório" });
      const pack = packStore.get(packId);
      if (!pack) return sendJson(res, 404, { message: "pacote não encontrado" });
      const submission = communityStore.create({
        pack,
        notes: body.notes,
        declarations: body.declarations,
        noticeVersion: body.noticeVersion
      });
      logEvent("info", `Envio da comunidade preparado para o pacote ${pack.id}.`);
      return sendJson(res, 201, { submission });
    }

    if (parts[1] === "community" && parts[2] === "submissions" && parts[3]) {
      const id = decodeURIComponent(parts[3]);
      if (parts.length === 4) {
        if (method === "GET") {
          const submission = communityStore.get(id);
          if (!submission) return sendJson(res, 404, { message: "envio não encontrado" });
          return sendJson(res, 200, { submission });
        }
        if (method === "DELETE") {
          if (!communityStore.remove(id)) return sendJson(res, 404, { message: "envio não encontrado" });
          logEvent("info", `Envio da comunidade ${id} removido.`);
          return sendJson(res, 200, { ok: true });
        }
        return methodNotAllowed(res, "GET, DELETE");
      }

      if (parts.length === 5 && parts[4] === "export") {
        if (method !== "GET") return methodNotAllowed(res, "GET");
        return sendAttachment(res, `${id}.json`, communityStore.exportSubmission(id));
      }

      if (parts.length === 5 && parts[4] === "pack") {
        if (method !== "GET") return methodNotAllowed(res, "GET");
        const submission = communityStore.get(id);
        if (!submission) return sendJson(res, 404, { message: "envio não encontrado" });
        return sendAttachment(res, `${submission.pack.id}.orbe`, communityStore.exportPack(id));
      }
    }

    if (pathname === "/api/library") {
      if (method !== "GET") return methodNotAllowed(res, "GET");
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      // A biblioteca sempre tenta o Ollama, mesmo em mock/nuvem: é ele quem
      // informa quais modelos já estão instalados. O cache evita repetir a
      // consulta a cada troca de página.
      const ollama = await loadOllama(url.searchParams.get("refresh") === "1");
      return sendJson(res, 200, libraryPayload({
        hardware: await hardwareInfoAsync({ forceGpu: url.searchParams.get("refresh") === "1" }),
        installedModels: ollama.models ?? [],
        ollama
      }));
    }

    if (pathname === "/api/status") {
      if (method !== "GET") return methodNotAllowed(res, "GET");
      const provider = await loadActiveProvider();
      const autoBackup = await autoBackupStore.status(profileStore.getSettings());
      return sendJson(res, 200, statusPayload(provider, autoBackup));
    }

    if (pathname === "/api/tts/status") {
      if (method !== "GET") return methodNotAllowed(res, "GET");
      return sendJson(res, 200, await tts.status());
    }

    if (pathname === "/api/tts/test") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const body = await readJson(req, config.maxBodyBytes);
      const requested = typeof body.text === "string" ? body.text.trim() : "";
      const text = requested || "Oi! Eu sou a Jenny. Esta é a minha voz local.";
      if (text.length > 300) {
        return sendJson(res, 400, { message: "o texto de teste passou de 300 caracteres" });
      }
      const voice = typeof body.voice === "string" ? body.voice.trim() : "";
      try {
        const result = await tts.speak(text, {
          voiceIds: voice ? [voice] : [],
          speed: 1
        });
        if (config.debug) {
          logEvent("info", `Teste de TTS gerado com ${result.engine} (${result.bytes} bytes).`);
        }
        return sendJson(res, 200, result);
      } catch (error) {
        const status = Number.isInteger(error.status) ? error.status : 502;
        logEvent("warn", `Teste de TTS falhou (${status}): ${error.message}`);
        return sendJson(res, status, { message: error.message });
      }
    }

    if (pathname === "/api/diagnostics") {
      if (method !== "GET") return methodNotAllowed(res, "GET");
      const provider = await loadActiveProvider();
      return sendJson(res, 200, diagnosticsPayload(provider));
    }

    if (pathname === "/api/diagnostics/export") {
      if (method !== "GET") return methodNotAllowed(res, "GET");
      const provider = await loadActiveProvider();
      const payload = `${JSON.stringify(diagnosticsPayload(provider), null, 2)}\n`;
      logEvent("info", "Relatório de diagnóstico exportado.");
      return sendAttachment(
        res,
        `orbe-studio-diagnostics-${backupStamp()}.json`,
        payload
      );
    }

    if (pathname === "/api/catalog/export") {
      if (method !== "GET") return methodNotAllowed(res, "GET");
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const ollama = await loadOllama(url.searchParams.get("refresh") === "1");
      const library = libraryPayload({
        hardware: hardwareInfo(),
        installedModels: ollama.models ?? [],
        ollama
      });
      let tools;
      try {
        tools = toolCatalog.list();
      } catch (error) {
        logEvent("warn", `catálogo Orbe Tools indisponível para exportação: ${error.message}`);
        tools = {
          format: "orbe-tools",
          schemaVersion: 1,
          updatedAt: null,
          packs: [],
          stats: {
            available: 0,
            installed: 0,
            updates: 0,
            personas: 0,
            prompts: 0,
            skills: 0,
            presets: 0
          }
        };
      }
      const payload = catalogExportPayload({
        library,
        tools,
        installedPacks: packStore.list()
      });
      logEvent("info", `Catálogo exportado: ${library.models.length} modelos, ${tools.packs.length} pacotes.`);
      return sendAttachment(
        res,
        `orbe-studio-catalog-${backupStamp()}.json`,
        `${JSON.stringify(payload, null, 2)}\n`
      );
    }

    if (pathname === "/api/metrics") {
      if (method === "GET") return sendJson(res, 200, await metricsPayload());
      if (method === "DELETE") {
        metrics.clear();
        return sendJson(res, 200, { ok: true });
      }
      return methodNotAllowed(res, "GET, DELETE");
    }

    if (pathname === "/api/backup/auto") {
      if (method === "GET") {
        return sendJson(res, 200, await autoBackupStore.status(profileStore.getSettings()));
      }
      if (method === "POST") {
        const result = await runAutoBackup(true);
        return sendJson(res, 200, result);
      }
      return methodNotAllowed(res, "GET, POST");
    }

    if (pathname === "/api/backup") {
      if (method !== "GET") return methodNotAllowed(res, "GET");
      const backup = createBackup({
        appVersion: GATEWAY_VERSION,
        profiles: profileStore.exportRaw(),
        packs: packStore.exportAll()
      });
      const payload = `${JSON.stringify(backup, null, 2)}\n`;
      if (Buffer.byteLength(payload) > BACKUP_MAX_BYTES) {
        return sendJson(res, 413, {
          message: `o backup passou de ${Math.round(BACKUP_MAX_BYTES / (1024 * 1024))} MB; reduza a biblioteca de pacotes`
        });
      }
      logEvent("info", `Backup gerado: ${backup.summary.profiles} perfis, ${backup.summary.packs} pacotes.`);
      return sendAttachment(
        res,
        `orbe-studio-backup-${backupStamp()}.json`,
        payload
      );
    }

    if (pathname === "/api/backup/preview") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const body = await readJson(req, Math.max(config.maxBodyBytes, BACKUP_MAX_BYTES));
      const loaded = await loadBackupSource(body);
      if (!loaded.ok) return sendJson(res, loaded.status, { message: loaded.message });
      const result = validateBackup(loaded.backup);
      if (!result.ok) {
        return sendJson(res, 400, { message: "backup inválido", errors: result.errors });
      }
      return sendJson(res, 200, {
        ok: true,
        name: loaded.name,
        warnings: result.warnings,
        preview: summarizeBackup(result.backup)
      });
    }

    if (pathname === "/api/restore") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const body = await readJson(req, Math.max(config.maxBodyBytes, BACKUP_MAX_BYTES));
      const loaded = await loadBackupSource(body);
      if (!loaded.ok) return sendJson(res, loaded.status, { message: loaded.message });
      const result = validateBackup(loaded.backup);
      if (!result.ok) {
        return sendJson(res, 400, { message: "backup inválido", errors: result.errors });
      }

      const sections = normalizeRestoreSections(body.sections);
      if (!hasRestoreSections(sections)) {
        return sendJson(res, 400, { message: "selecione pelo menos uma seção para restaurar" });
      }

      const merged = mergeBackupForRestore(
        profileStore.exportRaw(),
        result.backup.profiles,
        sections
      );

      let safetyBackup;
      try {
        safetyBackup = await writeSafetyBackup();
      } catch (error) {
        logEvent("error", `não consegui criar o backup de segurança: ${error.message}`);
        return sendJson(res, 500, { message: "não consegui criar o backup de segurança" });
      }

      let profileSummary;
      let packSummary = null;
      try {
        profileSummary = profileStore.importRaw(merged.state);
        if (sections.packs) packSummary = packStore.replaceAll(result.backup.packs);
      } catch (error) {
        logEvent("error", `falha ao restaurar o backup: ${error.message}`);
        return sendJson(res, 500, {
          message: "falha ao restaurar o backup; use a cópia de segurança",
          safetyBackup,
          details: error.message
        });
      }
      const settings = profileStore.getSettings();
      const desiredMode = BACKEND_MODES.has(settings.llmMode) && settings.llmMode
        ? settings.llmMode
        : (BACKEND_MODES.has(llmDefaults.mode) ? llmDefaults.mode : "mock");
      config.llm.mode = desiredMode;
      applySettingsToConfig(settings);
      if (!options.llm) llm = createLlm(config, log, secrets);
      ollamaCache = { at: 0, value: null };
      cloudCache.clear();

      for (const agent of store.list()) {
        if (profileStore.findProfileForAgent(agent)) profileStore.applyToAgent(agent);
      }

      const selectedNames = Object.entries(sections)
        .filter(([, enabled]) => enabled)
        .map(([name]) => name)
        .join(", ");
      logEvent(
        "info",
        `Backup restaurado (${selectedNames}): ${profileSummary.profiles} perfis, ${sections.packs ? packSummary.packs : 0} pacotes.`
      );
      return sendJson(res, 200, {
        ok: true,
        safetyBackup,
        profiles: profileSummary,
        packs: sections.packs ? packSummary : packStore.stats(),
        packsRestored: sections.packs,
        sections,
        warnings: [...result.warnings, ...merged.warnings]
      });
    }

    if (pathname === "/api/packs") {
      if (method === "GET") {
        return sendJson(res, 200, {
          packs: packStore.list(),
          stats: packStore.stats(),
          format: PACK_FORMAT,
          schemaVersion: PACK_SCHEMA_VERSION,
          languages: [...PACK_LANGUAGES],
          kinds: [...PACK_KINDS],
          mediaTypes: [...PACK_MEDIA_TYPES]
        });
      }
      if (method === "POST") {
        const body = await readJson(req, config.maxBodyBytes);
        const pack = packStore.save(body);
        logEvent("info", `Pacote ${pack.id} salvo.`);
        return sendJson(res, 201, { pack });
      }
      return methodNotAllowed(res, "GET, POST");
    }

    if (pathname === "/api/packs/validate") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const body = await readJson(req, config.maxBodyBytes);
      if (!body.pack || typeof body.pack !== "object") {
        return sendJson(res, 400, { message: "pack é obrigatório" });
      }
      const result = validatePack(body.pack, { requireFormat: Boolean(body.requireFormat) });
      const exists = result.pack.id ? Boolean(packStore.get(result.pack.id)) : false;
      return sendJson(res, 200, { ...result, exists });
    }

    if (pathname === "/api/packs/import") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const body = await readJson(req, config.maxBodyBytes);
      if (!body.pack || typeof body.pack !== "object") {
        return sendJson(res, 400, { message: "pack é obrigatório" });
      }
      const pack = packStore.import(body.pack, { replace: Boolean(body.replace) });
      logEvent("info", `Pacote ${pack.id} importado.`);
      return sendJson(res, 201, { pack });
    }

    if (parts[1] === "packs" && parts[2] && parts[3] === "apply" && parts.length === 4) {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const id = decodeURIComponent(parts[2]);
      const pack = packStore.get(id);
      if (!pack) return sendJson(res, 404, { message: "pacote não encontrado" });
      const body = await readJson(req, config.maxBodyBytes);
      const profileId = String(body.profileId ?? "").trim();
      if (!profileId) return sendJson(res, 400, { message: "profileId é obrigatório" });
      const profile = profileStore.applyPack(profileId, pack, {
        personaId: body.personaId,
        presetId: body.presetId,
        promptIds: Array.isArray(body.promptIds) ? body.promptIds : undefined,
        skillIds: Array.isArray(body.skillIds) ? body.skillIds : undefined
      });
      if (!profile) return sendJson(res, 404, { message: "perfil não encontrado" });
      syncProfileAgents(profile, {
        prompt: Boolean(body.personaId)
          || (Array.isArray(body.skillIds) && body.skillIds.length > 0)
      });
      logEvent("info", `Pacote ${pack.id} aplicado ao perfil ${profile.id}.`);
      return sendJson(res, 200, { profile, applied: profile.appliedPack });
    }

    if (parts[1] === "packs" && parts[2]) {
      const id = decodeURIComponent(parts[2]);
      if (parts.length === 3) {
        if (method === "GET") {
          const pack = packStore.get(id);
          if (!pack) return sendJson(res, 404, { message: "pacote não encontrado" });
          return sendJson(res, 200, { pack });
        }
        if (method === "PUT") {
          const body = await readJson(req, config.maxBodyBytes);
          const pack = packStore.update(id, body);
          logEvent("info", `Pacote ${pack.id} atualizado.`);
          return sendJson(res, 200, { pack });
        }
        if (method === "DELETE") {
          if (!packStore.remove(id)) return sendJson(res, 404, { message: "pacote não encontrado" });
          logEvent("info", `Pacote ${id} removido.`);
          return sendJson(res, 200, { ok: true });
        }
        return methodNotAllowed(res, "GET, PUT, DELETE");
      }

      if (parts.length === 4 && parts[3] === "export") {
        if (method !== "GET") return methodNotAllowed(res, "GET");
        const pack = packStore.get(id);
        if (!pack) return sendJson(res, 404, { message: "pacote não encontrado" });
        return sendAttachment(res, `${pack.id}.orbe`, packStore.export(id));
      }
    }

    if (pathname === "/api/models") {
      if (method !== "GET") return methodNotAllowed(res, "GET");
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const provider = await loadActiveProvider(url.searchParams.get("refresh") === "1");
      return sendJson(res, 200, {
        provider: provider.provider,
        mode: config.llm.mode,
        online: provider.online,
        url: provider.url,
        configured: provider.configured,
        error: provider.error,
        models: provider.models,
        model: provider.model,
        defaultModel: profileStore.getSettings().defaultModel || config.llm.model
      });
    }

    if (pathname === "/api/ollama/status") {
      if (method !== "GET") return methodNotAllowed(res, "GET");
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const status = await ollamaManager.status({ refresh: url.searchParams.get("refresh") === "1" });
      return sendJson(res, 200, {
        ...status,
        keepAlive: profileStore.getSettings().ollamaKeepAlive || ""
      });
    }

    if (pathname === "/api/ollama/start") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const result = await ollamaManager.start();
      ollamaCache = { at: 0, value: null };
      if (result.ok) logEvent("info", "Ollama iniciado pelo painel.");
      else logEvent("warn", `Não consegui iniciar o Ollama: ${result.error}`);
      return sendJson(res, result.ok ? 200 : 409, result);
    }

    if (pathname === "/api/ollama/stop") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const result = await ollamaManager.stop();
      ollamaCache = { at: 0, value: null };
      if (result.ok) logEvent("info", "Ollama parado pelo painel.");
      else logEvent("warn", result.error);
      return sendJson(res, result.ok ? 200 : 409, result);
    }

    if (pathname === "/api/ollama/remove") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const body = await readJson(req, config.maxBodyBytes);
      const model = cleanModelName(body.model);
      if (!model) return sendJson(res, 400, { message: "nome de modelo inválido" });
      try {
        const result = await ollamaManager.remove(model);
        ollamaCache = { at: 0, value: null };
        logEvent("info", `Modelo ${model} removido pelo painel.`);
        return sendJson(res, 200, result);
      } catch (error) {
        logEvent("warn", `Não consegui remover ${model}: ${error.message}`);
        return sendJson(res, error.status ?? 502, { message: error.message });
      }
    }

    if (pathname === "/api/ollama/unload") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const body = await readJson(req, config.maxBodyBytes);
      const model = cleanModelName(body.model);
      if (!model) return sendJson(res, 400, { message: "nome de modelo inválido" });
      try {
        return sendJson(res, 200, await ollamaManager.unload(model));
      } catch (error) {
        return sendJson(res, error.status ?? 502, { message: error.message });
      }
    }

    if (pathname === "/api/ollama/benchmark") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const body = await readJson(req, config.maxBodyBytes);
      const model = cleanModelName(body.model);
      if (!model) return sendJson(res, 400, { message: "nome de modelo inválido" });
      try {
        const result = await ollamaManager.benchmark(model, {
          runs: body.runs,
          prompt: body.prompt,
          keepAlive: profileStore.getSettings().ollamaKeepAlive || ""
        });
        logEvent("info", `Benchmark de ${model}: ${result.summary.averageTokensPerSecond ?? "?"} tokens/s.`);
        return sendJson(res, 200, result);
      } catch (error) {
        logEvent("warn", `Benchmark de ${model} falhou: ${error.message}`);
        return sendJson(res, error.status ?? 502, { message: error.message });
      }
    }

    if (pathname === "/api/ollama/pull") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const body = await readJson(req, config.maxBodyBytes);
      const model = cleanModelName(body.model);
      if (!model) return sendJson(res, 400, { message: "nome de modelo inválido" });

      res.writeHead(200, STREAM_HEADERS);
      const controller = new AbortController();
      const abort = () => {
        if (!res.writableEnded) controller.abort();
      };
      res.on("close", abort);
      req.on("aborted", abort);
      const cleanup = () => {
        res.off("close", abort);
        req.off("aborted", abort);
      };

      writeStreamEvent(res, { type: "start", model, at: new Date().toISOString() });
      try {
        const result = await ollamaManager.pull(model, {
          signal: controller.signal,
          onProgress: (event) => writeStreamEvent(res, { type: "progress", ...event })
        });
        writeStreamEvent(res, { type: "done", ...result });
        logEvent("info", `Download de ${model} concluído.`);
      } catch (error) {
        if (error?.name === "AbortError") {
          writeStreamEvent(res, { type: "cancelled", model });
          logEvent("info", `Download de ${model} cancelado.`);
        } else {
          writeStreamEvent(res, { type: "error", model, message: error.message });
          logEvent("warn", `Download de ${model} falhou: ${error.message}`);
        }
      } finally {
        cleanup();
        ollamaCache = { at: 0, value: null };
        if (!res.writableEnded) res.end();
      }
      return;
    }

    if (pathname === "/api/secrets") {
      if (method === "GET") {
        return sendJson(res, 200, {
          configured: secrets.publicState(),
          encryption: secrets.encryptionState()
        });
      }
      if (method === "PUT") {
        const body = await readJson(req, config.maxBodyBytes);
        const provider = String(body.provider ?? "").toLowerCase();
        if (!SECRET_PROVIDERS.includes(provider)) {
          return sendJson(res, 400, { message: "provedor inválido" });
        }
        const key = String(body.key ?? "").trim();
        if (key.length > 4096) {
          return sendJson(res, 400, { message: "a chave passou de 4096 caracteres" });
        }
        if (!secrets.set(provider, key)) {
          return sendJson(res, 409, {
            message: "não consegui salvar a chave: o secrets.json está criptografado e o DPAPI não está disponível neste modo",
            encryption: secrets.encryptionState()
          });
        }
        cloudCache.clear();
        logEvent("info", key
          ? `Chave do provedor ${providerLabel(provider)} atualizada.`
          : `Chave do provedor ${providerLabel(provider)} removida.`);
        return sendJson(res, 200, {
          configured: secrets.publicState(),
          encryption: secrets.encryptionState()
        });
      }
      return methodNotAllowed(res, "GET, PUT");
    }

    if (pathname === "/api/providers/test") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const body = await readJson(req, config.maxBodyBytes);
      const provider = String(body.provider ?? "").toLowerCase();
      if (provider !== "openai" && provider !== "gemini") {
        return sendJson(res, 400, { message: "provedor inválido" });
      }
      const result = provider === "openai"
        ? await loadOpenAiModels(true)
        : await loadGeminiModels(true);
      return sendJson(res, 200, {
        provider,
        ok: result.online,
        url: result.url,
        model: result.model,
        configured: result.configured,
        modelCount: result.models.length,
        models: result.models.slice(0, 40),
        error: result.error
      });
    }

    if (pathname === "/api/profiles") {
      if (method !== "GET") return methodNotAllowed(res, "GET");
      return sendJson(res, 200, {
        profiles: profileStore.list(),
        presets: presetList(),
        activeAgents: activeAgents()
      });
    }

    if (parts[1] === "profiles" && parts[2]) {
      const id = decodeURIComponent(parts[2]);
      if (parts.length === 3) {
        if (method === "GET") {
          const profile = profileStore.get(id);
          if (!profile) return sendJson(res, 404, { message: "perfil não encontrado" });
          return sendJson(res, 200, profile);
        }
        if (method === "PUT") {
          const body = await readJson(req, config.maxBodyBytes);
          const updated = profileStore.updateProfile(id, body);
          if (!updated) return sendJson(res, 404, { message: "perfil não encontrado" });
          syncProfileAgents(updated);
          return sendJson(res, 200, updated);
        }
        return methodNotAllowed(res, "GET, PUT");
      }

      if (parts.length === 4 && parts[3] === "history") {
        if (!profileStore.get(id)) return sendJson(res, 404, { message: "perfil não encontrado" });
        if (method === "GET") {
          return sendJson(res, 200, { messages: profileStore.history(id) });
        }
        if (method === "DELETE") {
          profileStore.clearHistory(id);
          for (const agent of store.list()) {
            if (agent.profileId !== id) continue;
            agent.history = [];
            agent.memory = "";
          }
          return sendJson(res, 200, { ok: true });
        }
        return methodNotAllowed(res, "GET, DELETE");
      }

      if (parts.length === 4 && parts[3] === "revert-pack") {
        if (method !== "POST") return methodNotAllowed(res, "POST");
        const profile = profileStore.revertPack(id);
        if (!profile) return sendJson(res, 404, { message: "perfil não encontrado" });
        syncProfileAgents(profile, { prompt: true });
        logEvent("info", `Pacote revertido no perfil ${profile.id}.`);
        return sendJson(res, 200, { profile });
      }

      if (parts.length === 4 && parts[3] === "memory") {
        const memory = profileStore.memory(id);
        if (!memory) return sendJson(res, 404, { message: "perfil não encontrado" });
        if (method === "GET") return sendJson(res, 200, { memory });
        if (method === "DELETE") {
          profileStore.clearMemory(id);
          for (const agent of store.list()) {
            if (agent.profileId === id) agent.memory = "";
          }
          return sendJson(res, 200, { ok: true });
        }
        return methodNotAllowed(res, "GET, DELETE");
      }
    }

    if (pathname === "/api/gateway/token") {
      if (method !== "POST" && method !== "DELETE") return methodNotAllowed(res, "POST, DELETE");
      if (tokenLocked(config)) {
        return sendJson(res, 409, {
          message: "O token vem de config.json ou GATEWAY_TOKEN e não pode ser alterado pela interface."
        });
      }

      if (method === "POST") {
        const token = writeGatewayToken(dataDir, generateToken());
        config.token = token;
        config.tokenManaged = true;
        config.tokenSource = "file";
        logEvent("info", "Token do gateway gerado; atualize o gameKey do addon.");
        return sendJson(res, 200, tokenState(config));
      }

      removeGatewayToken(dataDir);
      config.token = "";
      config.tokenManaged = false;
      config.tokenSource = "none";
      logEvent("warn", "Token do gateway removido; o addon volta a usar gameKey vazio.");
      return sendJson(res, 200, tokenState(config));
    }

    if (pathname === "/api/settings") {
      if (method === "GET") {
        return sendJson(res, 200, {
          settings: profileStore.getSettings(),
          presets: presetList(),
          secrets: secrets.publicState(),
          secretEncryption: secrets.encryptionState(),
          providers: providerState(),
          gateway: {
            host: config.host,
            port: config.port,
            tokenConfigured: Boolean(config.token),
            tokenManaged: Boolean(config.tokenManaged),
            tokenSource: config.tokenSource ?? (config.token ? "config" : "none"),
            dataDir: profileStore.dataDir
          }
        });
      }
      if (method === "PUT") {
        const body = await readJson(req, config.maxBodyBytes);
        const before = profileStore.getSettings();

        let desiredMode = null;
        if (Object.hasOwn(body, "llmMode")) {
          const requested = String(body.llmMode ?? "");
          if (requested !== "" && !BACKEND_MODES.has(requested)) {
            return sendJson(res, 400, { message: "backend inválido" });
          }
          desiredMode = requested || llmDefaults.mode || "mock";
          if (!BACKEND_MODES.has(desiredMode)) desiredMode = "mock";
        }

        const updated = profileStore.updateSettings(body);
        applySettingsToConfig(updated);

        if (desiredMode) {
          if (body.llmMode === "" && updated.llmMode === "") {
            // "Automático": volta ao modo do config.json sem gravar um override.
            config.llm.mode = desiredMode;
            if (!options.llm) llm = createLlm(config, log, secrets);
            ollamaCache = { at: 0, value: null };
            cloudCache.clear();
            logEvent("info", `Backend alterado para ${desiredMode}.`);
          } else if (updated.llmMode !== before.llmMode || config.llm.mode !== desiredMode) {
            setBackend(updated.llmMode || desiredMode);
          }
        } else if (["openaiUrl", "openaiModel", "geminiUrl", "geminiModel"].some((key) => Object.hasOwn(body, key))) {
          cloudCache.clear();
        }

        return sendJson(res, 200, {
          settings: updated,
          presets: presetList(),
          secrets: secrets.publicState(),
          secretEncryption: secrets.encryptionState(),
          providers: providerState()
        });
      }
      return methodNotAllowed(res, "GET, PUT");
    }

    if (pathname === "/api/test-chat") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const body = await readJson(req, config.maxBodyBytes);
      const profileId = String(body.profileId ?? "").trim();
      const message = String(body.message ?? "").trim();
      if (!profileId || !message) {
        return sendJson(res, 400, { message: "profileId e message são obrigatórios" });
      }
      if (message.length > 2000) {
        return sendJson(res, 400, { message: "a mensagem passou de 2000 caracteres" });
      }
      const agent = profileStore.agentForTest(profileId);
      if (!agent) return sendJson(res, 404, { message: "perfil não encontrado" });

      const history = [...agent.history, { role: "user", content: `Você: ${message}` }];
      const started = Date.now();
      try {
        const raw = await llm.generate({
          agent,
          userMessage: message,
          gameState: "Teste local pela interface do Orbe Studio.",
          senderName: "Você",
          history
        });
        const normalized = normalizeModelOutput(raw, agent);
        const elapsedMs = Date.now() - started;
        metrics.record({
          mode: config.llm.mode,
          model: metricModel(raw.stats),
          profileId,
          source: "test",
          elapsedMs,
          stats: raw.stats,
          memory: processMemory()
        });
        profileStore.remember(agent, "user", `Você: ${message}`, "test");
        profileStore.remember(agent, "assistant", normalized.message, "test");
        return sendJson(res, 200, {
          message: normalized.message,
          command: normalized.command,
          stats: raw.stats ?? null,
          elapsedMs,
          profile: profileStore.get(profileId)
        });
      } catch (error) {
        const timedOut = error?.name === "TimeoutError" || /timeout/i.test(String(error.message));
        return sendJson(res, timedOut ? 504 : 502, {
          message: timedOut
            ? "O modelo demorou demais para responder. Tente um modelo menor ou um preset mais econômico."
            : `Não consegui gerar a resposta: ${error.message}`
        });
      }
    }

    if (pathname === "/api/test-chat/stream") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const body = await readJson(req, config.maxBodyBytes);
      const profileId = String(body.profileId ?? "").trim();
      const message = String(body.message ?? "").trim();
      if (!profileId || !message) {
        return sendJson(res, 400, { message: "profileId e message são obrigatórios" });
      }
      if (message.length > 2000) {
        return sendJson(res, 400, { message: "a mensagem passou de 2000 caracteres" });
      }
      const agent = profileStore.agentForTest(profileId);
      if (!agent) return sendJson(res, 404, { message: "perfil não encontrado" });
      const history = [...agent.history, { role: "user", content: `Você: ${message}` }];
      return streamTestChat(req, res, { profileId, agent, message, history });
    }

    if (pathname === "/api/test-chat/regenerate") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const body = await readJson(req, config.maxBodyBytes);
      const profileId = String(body.profileId ?? "").trim();
      if (!profileId) return sendJson(res, 400, { message: "profileId é obrigatório" });
      const context = profileStore.testRegenerateContext(profileId);
      if (!context) {
        return sendJson(res, 400, { message: "não há uma resposta de teste para regenerar" });
      }
      const agent = profileStore.agentForTest(profileId);
      if (!agent) return sendJson(res, 404, { message: "perfil não encontrado" });
      return streamTestChat(req, res, {
        profileId,
        agent,
        message: context.message,
        history: context.history,
        regenerate: true
      });
    }

    if (pathname === "/api/test-chat/compare") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      if (config.llm.mode !== "ollama") {
        return sendJson(res, 400, { message: "a comparação de modelos está disponível apenas no modo Ollama" });
      }
      const body = await readJson(req, config.maxBodyBytes);
      const profileId = String(body.profileId ?? "").trim();
      const message = String(body.message ?? "").trim();
      const models = [...new Set(
        (Array.isArray(body.models) ? body.models : [])
          .map((model) => String(model ?? "").trim().slice(0, 200))
          .filter(Boolean)
      )].slice(0, 4);
      if (!profileId || !message || models.length === 0) {
        return sendJson(res, 400, { message: "profileId, message e models são obrigatórios" });
      }
      if (message.length > 2000) {
        return sendJson(res, 400, { message: "a mensagem passou de 2000 caracteres" });
      }
      const base = profileStore.agentForTest(profileId);
      if (!base) return sendJson(res, 404, { message: "perfil não encontrado" });

      const history = [...base.history, { role: "user", content: `Você: ${message}` }];
      const started = Date.now();
      const results = [];
      for (const model of models) {
        const modelStarted = Date.now();
        try {
          const raw = await llm.generate({
            agent: { ...base, model },
            userMessage: message,
            gameState: "Teste local pela interface do Orbe Studio.",
            senderName: "Você",
            history
          });
          const normalized = normalizeModelOutput(raw, { ...base, model });
          results.push({
            model,
            ok: true,
            message: normalized.message,
            command: normalized.command,
            stats: raw.stats ?? null,
            elapsedMs: Date.now() - modelStarted
          });
        } catch (error) {
          results.push({
            model,
            ok: false,
            message: "",
            command: [],
            stats: null,
            elapsedMs: Date.now() - modelStarted,
            error: testChatError(error)
          });
        }
      }
      return sendJson(res, 200, { results, elapsedMs: Date.now() - started });
    }

    if (pathname === "/api/test-chat/inspect") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const body = await readJson(req, config.maxBodyBytes);
      const profileId = String(body.profileId ?? "").trim();
      const message = String(body.message ?? "").trim();
      if (!profileId) return sendJson(res, 400, { message: "profileId é obrigatório" });
      if (message.length > 2000) {
        return sendJson(res, 400, { message: "a mensagem passou de 2000 caracteres" });
      }
      const agent = profileStore.agentForTest(profileId);
      if (!agent) return sendJson(res, 404, { message: "perfil não encontrado" });
      const history = message
        ? [...agent.history, { role: "user", content: `Você: ${message}` }]
        : agent.history.slice();
      const preview = inspectPrompt({
        agent,
        history,
        gameState: "Teste local pela interface do Orbe Studio.",
        senderName: "Você",
        userMessage: message
      });
      return sendJson(res, 200, {
        profile: profileStore.get(profileId),
        mode: config.llm.mode,
        settings: resolveLlmSettings(config, agent),
        systemPrompt: preview.systemPrompt,
        messages: preview.messages,
        tools: preview.tools,
        historyCount: agent.history.length
      });
    }

    if (pathname === "/api/connection/test") {
      if (method !== "POST") return methodNotAllowed(res, "POST");
      const payload = await connectionTestPayload();
      if (payload.ok) {
        logEvent("info", `Teste de conexão: ${payload.provider}${payload.model ? ` (${payload.model})` : ""} ok.`);
      } else {
        logEvent("warn", `Teste de conexão falhou: ${payload.error || payload.provider}`);
      }
      return sendJson(res, 200, payload);
    }

    if (pathname === "/api/update-check") {
      if (method !== "GET") return methodNotAllowed(res, "GET");
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const result = await checkForUpdate(url.searchParams.get("force") === "1");
      return sendJson(res, 200, result);
    }

    if (pathname === "/api/support") {
      if (method !== "GET") return methodNotAllowed(res, "GET");
      const provider = await loadActiveProvider();
      const diagnostics = diagnosticsPayload(provider);
      delete diagnostics.logs;
      const payload = {
        format: "orbe-support",
        schemaVersion: 1,
        generatedAt: new Date().toISOString(),
        app: { version: GATEWAY_VERSION },
        client: { ...clientState },
        diagnostics,
        logs: logs.slice(-200)
      };
      logEvent("info", "Pacote de suporte exportado.");
      return sendAttachment(
        res,
        `orbe-studio-support-${backupStamp()}.json`,
        `${JSON.stringify(payload, null, 2)}\n`
      );
    }

    if (pathname === "/api/logs") {
      if (method !== "GET") return methodNotAllowed(res, "GET");
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const requested = Number(url.searchParams.get("limit"));
      const limit = Number.isFinite(requested) ? Math.max(1, Math.min(500, requested)) : 80;
      return sendJson(res, 200, { logs: logs.slice(-limit), total: logs.length });
    }

    return sendJson(res, 404, { message: "rota da interface não encontrada", path: pathname });
  }

  async function handle(req, res) {
    const source = checkRequestSource(req, config);
    if (!source.ok) {
      return sendJson(res, 403, { message: "origem não permitida", code: "source_not_allowed" });
    }

    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathname = url.pathname;

    if (await serveUi(req, res, pathname)) return;

    if (pathname === "/health" || pathname === "/v1/health") {
      if (req.method !== "GET") return methodNotAllowed(res, "GET");
      return sendJson(res, 200, {
        status: "ok",
        version: GATEWAY_VERSION,
        llm: config.llm?.mode ?? "mock",
        agents: store.list().length,
        streams: subscribers.size,
        pending: pending.length,
        uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000)
      });
    }

    if (pathname.startsWith("/api/")) {
      try {
        return await handleApi(req, res, pathname);
      } catch (error) {
        if (error instanceof PackError) {
          return sendJson(res, error.status, {
            message: error.message,
            code: error.code,
            errors: error.details
          });
        }
        if (error?.status) {
          return sendJson(res, error.status, {
            message: error.message,
            ...(error.code ? { code: error.code } : {}),
            ...(Array.isArray(error.details) ? { errors: error.details } : {})
          });
        }
        log.error?.(`[gateway] erro na API: ${error?.stack || error?.message || error}`);
        return sendJson(res, 500, { message: "erro interno na API" });
      }
    }

    if (!isAuthorized(req, config)) {
      return sendJson(res, 401, { message: "token inválido" }, {
        "www-authenticate": 'Bearer realm="orbe-studio"'
      });
    }

    const route = parseRoute(pathname);
    if (!route) return sendJson(res, 404, { message: "rota não encontrada", path: pathname });

    if (route.kind === "responses") {
      if (req.method !== "GET") return methodNotAllowed(res, "GET");
      touchClient(req, "responses", route.game);

      res.writeHead(200, {
        ...SECURITY_HEADERS,
        "content-type": "application/x-json-stream; charset=utf-8",
        "cache-control": "no-cache, no-store",
        "connection": "keep-alive",
        "x-accel-buffering": "no"
      });
      res.flushHeaders?.();
      subscribers.set(res, { game: route.game, since: Date.now() });

      const cleanup = () => subscribers.delete(res);
      res.on("close", cleanup);
      res.on("error", cleanup);

      purgePending();
      const ready = [];
      for (let i = 0; i < pending.length; i++) {
        if (pending[i].game !== route.game) continue;
        ready.push(pending.splice(i, 1)[0].payload);
        i--;
      }
      for (const payload of ready) res.write(payload);
      return;
    }

    if (route.kind === "spawn") {
      if (req.method !== "POST") return methodNotAllowed(res, "POST");
      touchClient(req, "spawn", route.game);
      const body = await readJson(req, config.maxBodyBytes);
      const agent = store.spawn(body);
      try {
        const profile = profileStore.applyToAgent(agent);
        logEvent("info", `NPC criado: ${agent.name} (perfil ${profile.id}).`);
      } catch (error) {
        store.kill(agent.id);
        throw error;
      }
      return sendJson(res, 200, { npc_id: agent.id, id: agent.id });
    }

    if (route.kind === "chat") {
      if (req.method !== "POST") return methodNotAllowed(res, "POST");
      touchClient(req, "chat", route.game);
      const agent = store.get(route.npc);
      if (!agent) return sendJson(res, 404, { message: "NPC não encontrado" });

      const body = await readJson(req, config.maxBodyBytes);
      if (typeof body.sender_message !== "string" || !body.sender_message.trim()) {
        return sendJson(res, 400, { message: "sender_message é obrigatório" });
      }

      generate(agent, route.game, body);
      return sendJson(res, 200, { status: "queued" });
    }

    if (route.kind === "kill") {
      if (req.method !== "POST") return methodNotAllowed(res, "POST");
      touchClient(req, "kill", route.game);
      const removed = store.kill(route.npc);
      if (removed) logEvent("info", `NPC removido: ${route.npc}.`);
      return sendJson(res, 200, { ok: true, removed });
    }

    if (route.kind === "tts") {
      if (req.method !== "POST") return methodNotAllowed(res, "POST");
      touchClient(req, "tts");
      const body = await readJson(req, config.maxBodyBytes);
      if (typeof body.text !== "string" || !body.text.trim()) {
        return sendJson(res, 400, { message: "text é obrigatório" });
      }
      try {
        const result = await tts.speak(body.text, {
          voiceIds: Array.isArray(body.voice_ids) ? body.voice_ids : [],
          speed: body.speed
        });
        if (config.debug) {
          logEvent("info", `TTS gerado com ${result.engine} (${result.durationMs} ms de áudio).`);
        }
        // O JennyAI lê o campo "data" (o mesmo formato do Player2). A interface
        // usa "audio" em /api/tts/test; aqui evitamos duplicar o base64.
        const { audio, ...meta } = result;
        return sendJson(res, 200, { ...meta, data: audio });
      } catch (error) {
        const status = Number.isInteger(error.status) ? error.status : 502;
        logEvent("warn", `TTS falhou (${status}): ${error.message}`);
        return sendJson(res, status, { message: error.message });
      }
    }

    return sendJson(res, 404, { message: "rota não encontrada", path: pathname });
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((error) => {
      const status = Number.isInteger(error.status) ? error.status : 500;
      if (status >= 500) logEvent("error", `erro interno: ${error.stack ?? error.message}`);
      if (res.destroyed) return;
      if (!res.headersSent) {
        sendJson(res, status, { message: error.message });
      } else if (!res.writableEnded) {
        res.end();
      }
    });
  });

  server.timeout = 0;
  server.requestTimeout = 0;

  const heartbeat = setInterval(() => {
    for (const res of subscribers.keys()) {
      if (!res.writableEnded) res.write("\n");
    }
  }, HEARTBEAT_MS);
  heartbeat.unref?.();

  const autoBackupStartTimer = setTimeout(() => {
    runAutoBackup().catch((error) => {
      logEvent("error", `Backup automático falhou: ${error.message}`);
    });
  }, 5000);
  autoBackupStartTimer.unref?.();

  const autoBackupTimer = setInterval(() => {
    runAutoBackup().catch((error) => {
      logEvent("error", `Backup automático falhou: ${error.message}`);
    });
  }, 15 * 60 * 1000);
  autoBackupTimer.unref?.();

  let warmupPromise = null;
  let warmupTimer = null;

  /**
   * Aquece o modelo e o cache do prompt da personagem principal. É opcional
   * e nunca bloqueia o servidor; falhas viram apenas um aviso no log.
   */
  function warmup() {
    if (warmupPromise) return warmupPromise;
    if (config.llm?.mode !== "ollama" || config.llm?.warmup === false || typeof llm.warmup !== "function") {
      return Promise.resolve(false);
    }
    const agent = profileStore.agentForTest("jenny");
    if (!agent) return Promise.resolve(false);
    agent.history = [];
    warmupPromise = llm.warmup({ agent })
      .then(() => {
        logEvent("info", `Modelo aquecido: ${agent.model || config.llm.model}.`);
        return true;
      })
      .catch((error) => {
        logEvent("warn", `Aquecimento do modelo falhou: ${error.message}`);
        warmupPromise = null;
        return false;
      });
    return warmupPromise;
  }

  if (config.llm?.warmup !== false) {
    warmupTimer = setTimeout(() => {
      warmup();
    }, 1500);
    warmupTimer.unref?.();
  }

  async function close() {
    clearInterval(heartbeat);
    clearInterval(autoBackupTimer);
    clearTimeout(autoBackupStartTimer);
    if (warmupTimer) clearTimeout(warmupTimer);
    try {
      await ollamaManager.dispose();
    } catch {
      // O encerramento do gateway não depende do processo do Ollama.
    }
    for (const res of subscribers.keys()) res.end();
    subscribers.clear();
    try {
      profileStore.save();
    } catch {
      // O store já registra falhas de gravação; não bloqueia o encerramento.
    }
    const closed = new Promise((resolve) => server.close(resolve));
    server.closeAllConnections?.();
    await closed;
  }

  return { server, store, profileStore, packStore, communityStore, autoBackupStore, ollamaManager, close, warmup };
}
