/* Orbe Studio — interface do estúdio.
 * Sem frameworks: o objetivo é ser leve, legível e fácil de manter.
 */
import {
  applyStaticTranslations,
  countText,
  languageOptions,
  locale,
  plural,
  setLanguage,
  t
} from "./i18n.js";
import {
  CLOUD_PRESETS,
  GEMINI_FREE_MODELS,
  GEMINI_KEY_URL,
  cloudPresetById,
  freeModelsFor,
  matchCloudPreset,
  providerLabel
} from "./providers.js";
import { disposeViewer, mountViewer, renderViewerPage } from "./viewer.js";

const UI_HEADER = { "x-orbe-ui": "1" };
const AGE_NOTICE_VERSION = 1;

const PRESET_META = {
  economical: { badge: "Leve", tone: "success" },
  balanced: { badge: "Recomendado", tone: "accent" },
  immersive: { badge: "Pesado", tone: "warn" }
};

const OVERRIDE_FIELDS = [
  { key: "numCtx", label: "Contexto", hint: "tokens de memória", min: 512, max: 32768, step: 256 },
  { key: "numPredict", label: "Resposta máxima", hint: "tokens gerados", min: 16, max: 2048, step: 8 },
  { key: "temperature", label: "Criatividade", hint: "0 = objetiva, 2 = solta", min: 0, max: 2, step: 0.05 },
  { key: "topP", label: "Amostragem top-p", hint: "diversidade do texto", min: 0, max: 1, step: 0.01 },
  { key: "topK", label: "Amostragem top-k", hint: "candidatos por token", min: 0, max: 200, step: 1 },
  { key: "repeatPenalty", label: "Penalidade de repetição", hint: "evita frases repetidas", min: 0.5, max: 2, step: 0.01 },
  { key: "numGpu", label: "Camadas na GPU", hint: "-1 = automático", min: -1, max: 999, step: 1 },
  { key: "numThread", label: "Threads de CPU", hint: "processamento paralelo", min: 1, max: 64, step: 1 },
  { key: "timeoutMs", label: "Tempo limite", hint: "milissegundos", min: 1000, max: 600000, step: 1000 }
];

const state = {
  ready: false,
  page: localStorage.getItem("jenny.page") || "dashboard",
  status: null,
  settings: null,
  profiles: [],
  presets: [],
  models: null,
  ollama: null,
  ollamaBusy: false,
  pull: null,
  pullAbort: null,
  benchmarkBusy: false,
  library: null,
  libraryLoading: false,
  libraryError: "",
  libraryProfile: localStorage.getItem("jenny.libraryProfile") || "jenny",
  providers: null,
  secrets: null,
  tts: null,
  logs: [],
  metrics: null,
  packs: [],
  packMeta: null,
  packStats: null,
  packDraft: null,
  packImport: null,
  packFilter: { query: "", kind: "all" },
  applyPack: null,
  tools: [],
  toolsMeta: null,
  toolsStats: null,
  toolsError: "",
  community: [],
  communityMeta: null,
  communityStats: null,
  communityError: "",
  communityPack: "",
  communityNotes: "",
  chatProfile: localStorage.getItem("jenny.chatProfile") || "jenny",
  powerAgent: localStorage.getItem("jenny.powerAgent") || "jenny",
  chatMessages: new Map(),
  chatPending: false,
  chatLoadingFor: null,
  refreshing: false,
  ageGateOpen: false,
  ageBlocked: false,
  wizardOpen: false,
  wizardStep: "welcome",
  wizardBusy: false,
  wizardVoiceOk: false,
  wizardLibrary: null,
  restoreSource: null,
  restorePreview: null,
  restoreSections: { profiles: true, history: true, settings: true, packs: true },
  restoreBusy: false,
  connection: null,
  connectionBusy: false,
  logsFull: null,
  logFilter: "all",
  update: null,
  updateBusy: false,
  updateDismissed: localStorage.getItem("jenny.updateDismissed") || "",
  updater: null,
  updaterInitialized: false,
  updaterBusy: false,
  updaterUnsubscribe: null,
  appPreferences: null,
  paletteIndex: 0
};

let confirmAction = null;
let toastTimer = null;
let previewAudio = null;
let chatAbort = null;
let chatRenderFrame = 0;
let wizardLibraryPromise = null;

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const icon = {
  copy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3"/></svg>`,
  refresh: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>`,
  chevron: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>`,
  spark: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v3M12 18v3M4.2 7.5l2.6 1.5M17.2 15l2.6 1.5M4.2 16.5l2.6-1.5M17.2 9l2.6-1.5"/><circle cx="12" cy="12" r="3.2"/></svg>`,
  chat: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8.5 8.5 0 0 1-8.5 8.5H5l-2 2V12A8.5 8.5 0 0 1 11.5 3.5h1A8.5 8.5 0 0 1 21 12Z"/><path d="M8 11h8M8 15h5"/></svg>`,
  sliders: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="7" cy="17" r="2"/></svg>`,
  history: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg>`,
  close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>`,
  warning: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 9v5M12 17.5v.1"/></svg>`,
  cpu: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="3"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/></svg>`,
  external: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg>`,
  shield: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 7.7-7 10-4-2.3-7-5.5-7-10V6l7-3Z"/><path d="m9 12 2 2 4-4"/></svg>`,
  box: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="M4 7.5l8 4.5 8-4.5"/><path d="M12 12v9"/></svg>`,
  plus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`,
  download: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 19h16"/></svg>`,
  upload: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 19h16"/></svg>`,
  image: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 15-5-5L5 20"/></svg>`,
  edit: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4l10-10-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>`,
  info: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.1"/></svg>`,
  help: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4.1 1.9c-.9.7-1.6 1.2-1.6 2.6"/><path d="M12 17h.01"/></svg>`,
  search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>`,
  undo: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 7 4 12l5 5"/><path d="M4 12h9a6 6 0 0 1 6 6v1"/></svg>`,
  stop: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>`
};

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
}[character]));

async function api(path, options = {}) {
  const headers = { ...UI_HEADER, ...(options.headers ?? {}) };
  let body = options.body;
  if (body !== undefined && typeof body !== "string") {
    headers["content-type"] = "application/json";
    body = JSON.stringify(body);
  }

  const response = await fetch(path, { ...options, headers, body });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text };
  }

  if (!response.ok) {
    const error = new Error(data?.message || `Erro HTTP ${response.status}`);
    error.status = response.status;
    error.data = data;
    error.errors = Array.isArray(data?.errors) ? data.errors : [];
    throw error;
  }
  return data;
}

function profileById(id) {
  return state.profiles.find((profile) => profile.id === id) ?? null;
}

function appliedPackLabel(applied) {
  if (!applied) return "";
  return applied.personaName && applied.personaName !== applied.packName
    ? `${applied.packName} · ${applied.personaName}`
    : applied.packName;
}

function presetById(id) {
  return state.presets.find((preset) => preset.id === id)
    ?? state.presets.find((preset) => preset.id === "balanced")
    ?? null;
}

function presetMeta(id) {
  const meta = PRESET_META[id] ?? PRESET_META.balanced;
  return { ...meta, badge: t(meta.badge) };
}

function modelDefault() {
  return state.settings?.defaultModel || state.models?.defaultModel || "";
}

function explicitDefaultModel() {
  return state.settings?.defaultModel || "";
}

function modelFor(profile) {
  return profile?.model || modelDefault();
}

function modelLabel(profile) {
  return modelFor(profile) || t("Não definido");
}

function libraryModelById(id) {
  return (state.library?.models ?? []).find((model) => model.id === id) ?? null;
}

function libraryPresetById(id) {
  return (state.library?.presets ?? []).find((preset) => preset.id === id) ?? null;
}

function libraryTierLabel(tier) {
  const labels = {
    low: t("PC modesto"),
    mid: t("PC intermediário"),
    high: t("PC forte"),
    ultra: t("PC avançado")
  };
  return labels[tier] ?? t("PC intermediário");
}

function libraryReason(reason) {
  if (reason === "low_memory") return t("Pouca RAM; comece com um modelo pequeno e o preset Leve.");
  if (reason === "mid_memory") return t("RAM suficiente para um modelo 3B com o preset Equilibrado.");
  if (reason === "high_memory") return t("RAM suficiente para um modelo 7B; o preset Equilibrado mantém a latência sob controle.");
  if (reason === "ultra_memory") return t("Muita RAM/VRAM; experimente um modelo 14B com o preset Imersivo.");
  if (reason === "gpu_vram") return t("A VRAM da GPU limita o modelo que cabe inteiro; escolhi uma opção segura.");
  return t("O preset equilibrado é o ponto de partida seguro para este PC.");
}

function modelLanguageLabel(model) {
  const labels = {
    pt_br: "PT-BR",
    en: "EN",
    es: "ES",
    ru: "RU",
    multi: "Multi"
  };
  return (model?.languages ?? []).map((code) => labels[code] ?? code).join(" · ");
}

function normalizedOverrides(value) {
  return Object.fromEntries(
    Object.entries(value ?? {}).sort(([left], [right]) => left.localeCompare(right))
  );
}

function libraryPresetInUse(profile, preset) {
  if (!profile || !preset) return false;
  return profile.preset === preset.base
    && JSON.stringify(normalizedOverrides(profile.overrides)) === JSON.stringify(normalizedOverrides(preset.overrides));
}

function providerMode() {
  return state.status?.gateway.mode ?? state.settings?.llmMode ?? "mock";
}

function isCloudMode() {
  const mode = providerMode();
  return mode === "openai" || mode === "gemini";
}

function modeLabel() {
  const mode = providerMode();
  if (mode === "ollama") return "Ollama";
  if (mode === "openai") return t("OpenAI-compatível");
  if (mode === "gemini") return "Gemini";
  return t("Modo teste");
}

function modeTone() {
  const mode = providerMode();
  return mode === "ollama" ? "accent" : "warn";
}

function currentModelLabel() {
  const mode = providerMode();
  if (mode === "openai" || mode === "gemini") {
    return state.status?.provider?.model || t("Não definido");
  }
  if (mode === "ollama") return modelDefault() || t("Não definido");
  return t("Sem modelo");
}

/** Preferências de voz: o perfil só grava quando o usuário muda algo. */
function ttsConfig() {
  const settings = state.settings ?? {};
  const statusTts = state.status?.tts ?? {};
  return {
    enabled: settings.ttsEnabled ?? statusTts.enabled ?? true,
    engine: settings.ttsEngine ?? statusTts.engine ?? "auto",
    voice: settings.ttsVoice ?? statusTts.voice ?? ""
  };
}

function ttsStatusInfo(tts = state.tts) {
  if (!tts) {
    return {
      label: t("Não configurada"),
      tone: "warn",
      note: t("Status da voz indisponível.")
    };
  }
  if (!tts.enabled) {
    return { label: t("Desativada"), tone: "warn", note: t("Voz desativada.") };
  }
  if (tts.available) {
    return {
      label: t("Pronta"),
      tone: "success",
      note: t("Voz pronta: {voice}", { voice: tts.voice || t("Automática (feminina pt-BR)") })
    };
  }
  if (tts.reason === "piper_missing") {
    return { label: t("Sem voz"), tone: "warn", note: t("Piper não configurado.") };
  }
  if (tts.reason === "voice_not_found") {
    return {
      label: t("Sem voz"),
      tone: "warn",
      note: t("A voz escolhida não está instalada no Windows.")
    };
  }
  return {
    label: t("Sem voz"),
    tone: "warn",
    note: t("Nenhuma voz pt-BR instalada. Instale o pacote de idioma Português (Brasil) no Windows.")
  };
}

function ttsEngineOptions(selected) {
  const current = ["auto", "sapi", "piper", "none"].includes(selected) ? selected : "auto";
  const entries = [
    ["auto", t("Automático (recomendado)")],
    ["sapi", "Windows SAPI"],
    ["piper", t("Piper (opcional)")],
    ["none", t("Nenhum")]
  ];
  return entries.map(([value, label]) => (
    `<option value="${value}" ${value === current ? "selected" : ""}>${esc(label)}</option>`
  )).join("");
}

function ttsVoiceOptions(selected) {
  const voices = state.tts?.voices ?? [];
  const current = String(selected ?? "");
  const rows = [
    `<option value="" ${current ? "" : "selected"}>${esc(t("Automática (feminina pt-BR)"))}</option>`
  ];
  for (const voice of voices) {
    const details = [voice.culture, voice.gender].filter(Boolean).join(", ");
    rows.push(
      `<option value="${esc(voice.name)}" ${voice.name === current ? "selected" : ""}>${esc(details ? `${voice.name} (${details})` : voice.name)}</option>`
    );
  }
  if (current && !voices.some((voice) => voice.name === current)) {
    rows.push(`<option value="${esc(current)}" selected>${esc(current)}</option>`);
  }
  return rows.join("");
}

function cloudPresetLabel(preset) {
  return preset.id === "custom" ? t("Personalizado") : preset.label;
}

function secretProviderLabel(id) {
  if (id === "gemini") return "Gemini";
  const preset = CLOUD_PRESETS.find((item) => item.id === id);
  return preset ? cloudPresetLabel(preset) : providerLabel(id);
}

function cloudPresetOptions(providerInfo) {
  const active = matchCloudPreset(providerInfo?.url);
  return CLOUD_PRESETS.map((preset) => (
    `<option value="${esc(preset.id)}" ${preset.id === active ? "selected" : ""}>${esc(cloudPresetLabel(preset))}${preset.free ? ` · ${esc(t("grátis"))}` : ""}</option>`
  )).join("");
}

/** Modelos gratuitos conhecidos do atalho ativo (OpenRouter/Groq/Gemini). */
function freeModelChoices(providerId) {
  return providerId === "gemini" ? GEMINI_FREE_MODELS : freeModelsFor(providerId);
}

function freeModelOptions(providerId, selected) {
  const models = freeModelChoices(providerId);
  if (!models.length) return "";
  const current = String(selected ?? "");
  return [
    `<option value="">${esc(t("Escolha um modelo gratuito"))}</option>`,
    ...models.map((model) => (
      `<option value="${esc(model.id)}" ${model.id === current ? "selected" : ""}>${esc(model.label)}</option>`
    ))
  ].join("");
}

function freeModelField(providerId, selected) {
  const choices = freeModelChoices(providerId);
  return `
    <label class="field" data-free-model-field style="${choices.length ? "" : "display:none"}">
      <span>${t("Modelo gratuito")}</span>
      <select name="freeModel" data-change="cloud-free-model">${freeModelOptions(providerId, selected)}</select>
      <small class="hint">${t("Preenche o campo de modelo. A lista muda com o tempo; você pode digitar outro nome.")}</small>
    </label>`;
}

/** Endereço e rótulo do link de chave do atalho ativo. */
function providerKeyInfo(providerId) {
  if (providerId === "gemini") {
    return { url: GEMINI_KEY_URL, label: t("Obter chave grátis") };
  }
  const preset = cloudPresetById(providerId);
  return {
    url: preset?.keyUrl || "",
    label: preset?.free ? t("Obter chave grátis") : t("Abrir painel do provedor")
  };
}

/** Preenche endereço e modelo ao escolher um atalho; os campos continuam editáveis. */
function applyCloudPreset(select) {
  const form = select.closest("form");
  const preset = cloudPresetById(select.value);
  if (!form || !preset) return;

  const urlInput = form.elements.namedItem("url");
  const modelInput = form.elements.namedItem("model");
  if (!(urlInput instanceof HTMLInputElement) || !(modelInput instanceof HTMLInputElement)) return;

  if (preset.id !== "custom") {
    urlInput.value = preset.url;
    modelInput.value = preset.model;
  }
  urlInput.placeholder = preset.url || "https://...";
  modelInput.placeholder = preset.model || t("nome do modelo");

  const freeSelect = form.elements.namedItem("freeModel");
  if (freeSelect instanceof HTMLSelectElement) {
    freeSelect.innerHTML = freeModelOptions(preset.id, preset.model);
    const field = freeSelect.closest("label");
    if (field instanceof HTMLElement) {
      field.style.display = freeModelChoices(preset.id).length ? "" : "none";
    }
  }

  const keyLink = form.querySelector("[data-provider-key-link]");
  const keyInfo = providerKeyInfo(preset.id);
  if (keyLink instanceof HTMLAnchorElement) {
    if (keyInfo.url) {
      keyLink.href = keyInfo.url;
      keyLink.textContent = keyInfo.label;
      keyLink.style.display = "";
    } else {
      keyLink.style.display = "none";
    }
  }
  if (preset.id === "custom") urlInput.focus();
}

function baseUrl() {
  if (!state.status) return "http://127.0.0.1:4316/v1";
  let host = state.status.gateway.host === "0.0.0.0" ? "127.0.0.1" : state.status.gateway.host;
  if (host.includes(":") && !host.startsWith("[")) host = `[${host}]`;
  return `http://${host}:${state.status.gateway.port}/v1`;
}

function totalHistory() {
  return state.profiles.reduce((total, profile) => total + (profile.historyCount || 0), 0);
}

function activeAgentsCount() {
  return state.status?.gateway.agents ?? state.status?.activeAgents?.length ?? 0;
}

function isAgentActive(profileId) {
  return Boolean(state.status?.activeAgents?.some((agent) => agent.profileId === profileId));
}

function formatBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return "";
  const gb = value / 1e9;
  if (gb >= 1) {
    const formatted = new Intl.NumberFormat(locale(), {
      minimumFractionDigits: 0,
      maximumFractionDigits: gb >= 10 ? 0 : 1
    }).format(gb);
    return `${formatted} GB`;
  }
  const mb = value / 1e6;
  if (mb >= 1) {
    return `${new Intl.NumberFormat(locale()).format(Math.max(1, Math.round(mb)))} MB`;
  }
  return `${new Intl.NumberFormat(locale()).format(Math.max(1, Math.round(value / 1e3)))} KB`;
}

function formatNumber(value) {
  return new Intl.NumberFormat(locale()).format(Number(value));
}

function formatGb(value) {
  return new Intl.NumberFormat(locale(), {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1
  }).format(Number(value) || 0);
}

function formatTemperature(value) {
  return new Intl.NumberFormat(locale(), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(Number(value));
}

function formatTime(timestamp) {
  const value = Number(timestamp);
  if (!Number.isFinite(value)) return "";
  return new Date(value).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
}

function autoBackupInfo() {
  const status = state.status?.autoBackup ?? {};
  const enabled = state.settings?.autoBackupEnabled !== false;
  const count = Number(status.count) || 0;
  const last = status.lastBackupAt ? formatDateTime(status.lastBackupAt) : "";
  return {
    enabled,
    count,
    last,
    label: enabled ? t("Ativado") : t("Desativado"),
    note: last
      ? t("Último backup em {date}.", { date: last })
      : t("Nenhum backup automático ainda."),
    directory: status.directory ?? "",
    files: Array.isArray(status.files) ? status.files : []
  };
}

function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" });
}

function timeAgo(timestamp) {
  const value = Number(timestamp);
  if (!Number.isFinite(value)) return t("agora");
  const seconds = Math.max(0, Math.round((Date.now() - value) / 1000));
  if (seconds < 45) return t("agora");
  const formatter = new Intl.RelativeTimeFormat(locale(), { numeric: "auto", style: "short" });
  if (seconds < 3600) return formatter.format(-Math.round(seconds / 60), "minute");
  if (seconds < 86400) return formatter.format(-Math.round(seconds / 3600), "hour");
  return formatter.format(-Math.round(seconds / 86400), "day");
}

function formatDuration(seconds) {
  const value = Math.max(0, Number(seconds) || 0);
  if (value < 60) return `${Math.round(value)}s`;
  if (value < 3600) return `${Math.floor(value / 60)} min`;
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  return minutes ? `${hours} h ${minutes} min` : `${hours} h`;
}

function formatLatency(ms) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value < 0) return "—";
  if (value < 1) return "<1 ms";
  if (value < 1000) return `${Math.round(value)} ms`;
  return `${new Intl.NumberFormat(locale(), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  }).format(value / 1000)} s`;
}

function memoryTurnsTotal() {
  return state.profiles.reduce((total, profile) => total + (profile.memory?.turns ?? 0), 0);
}

function profilesWithMemory() {
  return state.profiles.filter((profile) => (profile.memory?.turns ?? 0) > 0).length;
}

function recommendationReason(reason) {
  if (reason === "low_memory") return t("Pouca memória RAM neste PC; o preset econômico evita engasgos.");
  if (reason === "slow_responses") return t("As respostas recentes estão lentas; o preset econômico reduz o contexto.");
  if (reason === "fast_responses") return t("As respostas estão rápidas e há memória sobrando para um preset mais imersivo.");
  return t("O preset equilibrado é o ponto de partida seguro para este PC.");
}

function avatarClass(id) {
  return PRESET_META[id] ? `avatar avatar-${id}` : "avatar avatar-npc";
}

function avatarHtml(profile, small = false) {
  const name = profile?.name || "NPC";
  const initial = esc(name.trim().charAt(0).toUpperCase() || "?");
  return `<div class="${avatarClass(profile?.id)}${small ? " small" : ""}" aria-hidden="true">${initial}</div>`;
}

function pageHead(eyebrow, title, description, actions = "") {
  return `
    <div class="page-head">
      <div>
        <span class="eyebrow">${esc(eyebrow)}</span>
        <h1>${esc(title)}</h1>
        <p>${esc(description)}</p>
      </div>
      ${actions ? `<div class="page-actions">${actions}</div>` : ""}
    </div>`;
}

function presetSpecs(preset) {
  const options = preset?.options ?? {};
  const specs = [
    [t("Contexto"), `${formatNumber(options.numCtx ?? 0)} tokens`],
    [t("Resposta"), `${formatNumber(options.numPredict ?? 0)} tokens`],
    [t("Criatividade"), formatTemperature(options.temperature ?? 0)]
  ];
  if (options.numThread !== undefined) {
    const suffix = preset.numThreadAuto ? ` (${t("Automático")})` : "";
    specs.push([t("Threads de CPU"), `${options.numThread}${suffix}`]);
  }
  return specs;
}

function modelOptions(selected, emptyLabel = t("Usar o modelo padrão")) {
  const names = new Set();
  for (const model of state.models?.models ?? []) names.add(model.name);
  for (const name of [selected, modelDefault()]) {
    if (name) names.add(name);
  }

  const options = [`<option value="">${esc(emptyLabel)}</option>`];
  for (const name of [...names].sort((a, b) => a.localeCompare(b, locale()))) {
    const installed = (state.models?.models ?? []).some((model) => model.name === name);
    options.push(`<option value="${esc(name)}" ${name === selected ? "selected" : ""}>${esc(name)}${installed ? "" : t(" (não instalado)")}</option>`);
  }
  return options.join("");
}

function presetOptions(selected) {
  return state.presets.map((preset) => (
    `<option value="${esc(preset.id)}" ${preset.id === selected ? "selected" : ""}>${esc(t(preset.name))}</option>`
  )).join("");
}

function localizeLog(message) {
  const text = String(message ?? "");
  let match = text.match(/^NPC criado: (.+) \(perfil (.+)\)\.$/);
  if (match) return t("NPC criado: {name} (perfil {profile}).", { name: match[1], profile: match[2] });
  match = text.match(/^NPC removido: (.+)\.$/);
  if (match) return t("NPC removido: {npc}.", { npc: match[1] });
  match = text.match(/^Backend alterado para (.+)\.$/);
  if (match) return t("Backend alterado para {mode}.", { mode: match[1] });
  match = text.match(/^falha ao gerar resposta de (.+): (.+)$/);
  if (match) return t("Falha ao gerar resposta de {name}: {error}", { name: match[1], error: match[2] });
  match = text.match(/^erro interno: (.+)$/);
  if (match) return t("erro interno: {error}", { error: match[1] });
  return text;
}

function logRows(limit = 8) {
  const entries = state.logs.slice(-limit).reverse();
  if (entries.length === 0) {
    return `<div class="empty-state"><strong>${t("Nenhuma atividade ainda")}</strong><p>${t("Abra o jogo ou envie uma mensagem de teste para ver os eventos aqui.")}</p></div>`;
  }
  return `<div class="log-list">${entries.map((entry) => `
    <div class="log-row ${esc(entry.level)}">
      <span class="log-time">${esc(formatTime(entry.at))}</span>
      <span class="log-message">${esc(localizeLog(entry.message))}</span>
    </div>`).join("")}</div>`;
}

/* --------------------------- Diagnóstico (0.16) --------------------------- */

const CLIENT_ROUTE_KEYS = {
  responses: "conexão",
  spawn: "criação de NPC",
  chat: "conversa",
  kill: "remoção",
  tts: "voz"
};

function clientInfo() {
  const client = state.status?.client ?? {};
  const lastSeenAt = Number(client.lastSeenAt) || 0;
  const streams = Number(state.status?.gateway?.streams) || 0;
  const routeKey = CLIENT_ROUTE_KEYS[client.lastRoute];
  const recent = lastSeenAt > 0 && Date.now() - lastSeenAt < 10 * 60 * 1000;
  return {
    lastSeenAt,
    seen: lastSeenAt > 0,
    recent,
    streams,
    connected: recent || streams > 0,
    when: lastSeenAt ? timeAgo(lastSeenAt) : t("nunca"),
    route: routeKey ? t(routeKey) : String(client.lastRoute ?? ""),
    game: String(client.lastGame ?? ""),
    requests: Number(client.requests) || 0
  };
}

function gatewayTokenInfo() {
  const gateway = state.status?.gateway ?? {};
  const token = String(gateway.token ?? "");
  return {
    token,
    configured: Boolean(gateway.tokenConfigured ?? token),
    managed: Boolean(gateway.tokenManaged),
    source: String(gateway.tokenSource ?? (token ? "config" : "none"))
  };
}

function gatewayTokenPath() {
  const directory = String(state.status?.dataDir ?? "data").replace(/[\\/]+$/, "");
  return `${directory}/gateway-token.txt`;
}

function gatewayTokenBox() {
  const info = gatewayTokenInfo();
  if (!info.configured) {
    return `
      <div class="token-box">
        <div class="token-head">
          <strong>${t("Token do gateway desativado")}</strong>
          <span class="badge warn">${t("Sem token")}</span>
        </div>
        <p class="card-note">${t("Instalações novas criam um token automaticamente. Você pode ativar um token em Configurações para proteger o gateway de outros processos locais.")}</p>
      </div>`;
  }
  return `
    <div class="token-box">
      <div class="token-head">
        <strong>${t("Token do gateway")}</strong>
        <span class="badge success">${t("Token ativo")}</span>
      </div>
      <div class="base-url">
        <code>${esc(info.token)}</code>
        <button class="icon-btn" data-action="copy" data-copy="${esc(info.token)}" title="${t("Copiar token")}" aria-label="${t("Copiar token")}">${icon.copy}</button>
      </div>
      <p class="card-note">${t("Cole este valor em gameKey no config/jennyai.json. Trate como uma senha: quem tiver o token pode falar com o gateway.")}</p>
      <p class="card-note">${t("O token também protege contra sites maliciosos que tentem falar com o gateway pelo navegador.")}</p>
    </div>`;
}

function dashboardChecks() {
  const gateway = state.status?.gateway;
  const provider = state.status?.provider;
  const mode = providerMode();
  const client = clientInfo();
  const backup = autoBackupInfo();
  const installed = new Set((state.models?.models ?? []).map((model) => model.name));
  const checks = [];

  checks.push({
    id: "gateway",
    tone: gateway ? "success" : "warn",
    label: t("Gateway local"),
    detail: gateway
      ? t("No ar há {duration}.", { duration: formatDuration(gateway.uptimeSeconds ?? 0) })
      : t("O gateway não respondeu."),
    action: null
  });

  if (mode === "mock") {
    checks.push({
      id: "backend",
      tone: "info",
      label: t("Modo teste"),
      detail: t("Nenhum modelo conectado; as respostas são simuladas."),
      action: { page: "settings", label: t("Configurar") }
    });
  } else if (mode === "ollama") {
    checks.push({
      id: "backend",
      tone: provider?.online ? "success" : "warn",
      label: "Ollama",
      detail: provider?.online
        ? t("Online em {url}.", { url: provider.url ?? "127.0.0.1:11434" })
        : t("Offline. Abra o Ollama ou confira o endereço."),
      action: { page: "settings", label: t("Configurar") }
    });
  } else {
    checks.push({
      id: "backend",
      tone: provider?.online && provider?.configured ? "success" : "warn",
      label: providerLabel(mode),
      detail: provider?.configured
        ? (provider?.online
          ? t("Chave configurada e provedor online.")
          : t("Chave configurada, mas o provedor não respondeu."))
        : t("Chave não configurada."),
      action: { page: "settings", label: t("Configurar") }
    });
  }

  const modelName = mode === "openai" || mode === "gemini" ? provider?.model ?? "" : modelDefault();
  if (mode === "mock") {
    checks.push({
      id: "model",
      tone: "info",
      label: t("Modelo"),
      detail: t("Modelo não é necessário no modo teste."),
      action: null
    });
  } else if (!modelName) {
    checks.push({
      id: "model",
      tone: "warn",
      label: t("Modelo"),
      detail: t("Nenhum modelo definido."),
      action: { page: "models", label: t("Ver modelos") }
    });
  } else if (mode === "ollama" && !installed.has(modelName) && !installed.has(`${modelName}:latest`)) {
    checks.push({
      id: "model",
      tone: "warn",
      label: t("Modelo"),
      detail: t("Modelo {model} não encontrado no Ollama.", { model: modelName }),
      action: { page: "models", label: t("Ver modelos") }
    });
  } else {
    checks.push({
      id: "model",
      tone: "success",
      label: t("Modelo"),
      detail: t("Modelo: {model}.", { model: modelName }),
      action: null
    });
  }

  checks.push({
    id: "client",
    tone: client.connected ? "success" : "info",
    label: t("Addon do jogo"),
    detail: client.seen
      ? t("Última chamada {when} ({route}).", { when: client.when, route: client.route })
      : t("Nenhuma chamada do addon ainda."),
    action: null
  });

  checks.push({
    id: "backup",
    tone: backup.enabled || backup.count > 0 ? "success" : "info",
    label: t("Backup automático"),
    detail: backup.enabled
      ? t("Ativado com {count}.", { count: countText(backup.count, "cópia", "cópias") })
      : backup.note,
    action: { page: "settings", label: t("Configurar") }
  });

  return checks;
}

function connectionResultHtml() {
  const result = state.connection;
  if (!result) return "";
  const details = [];
  if (result.ok) {
    const provider = result.provider ? providerLabel(result.provider) : modeLabel();
    details.push(t("Provedor: {provider}.", { provider }));
    if (result.model) details.push(t("Modelo: {model}.", { model: result.model }));
    if (result.mode === "mock") details.push(t("Modo teste: o protocolo local respondeu."));
    details.push(t("Resposta em {time}.", { time: formatLatency(result.elapsedMs) }));
  } else {
    details.push(result.error || t("O provedor não respondeu."));
  }
  return `
    <div class="connection-result ${result.ok ? "success" : "danger"}" role="status">
      <span class="connection-icon">${result.ok ? icon.check : icon.warning}</span>
      <div>
        <strong>${result.ok ? t("Conexão ok") : t("A conexão falhou")}</strong>
        <span>${esc(details.join(" "))}</span>
      </div>
    </div>`;
}

function healthCard() {
  const checks = dashboardChecks();
  const ready = checks.filter((check) => check.tone === "success").length;
  const allReady = ready === checks.length;
  return `
    <div class="card mb-20 health-card" id="health-card">
      <div class="card-head">
        <div>
          <h2>${t("Saúde do estúdio")}</h2>
          <p>${t("Checklist local para saber o que falta para conversar no jogo.")}</p>
        </div>
        <span class="badge ${allReady ? "success" : "warn"}" id="health-badge">${allReady ? icon.check : icon.warning} ${t("{ok} de {total} prontos", { ok: ready, total: checks.length })}</span>
      </div>
      <div class="health-list">
        ${checks.map((check) => `
          <div class="health-item ${esc(check.tone)}" data-health="${esc(check.id)}">
            <span class="health-dot">${check.tone === "success" ? icon.check : check.tone === "warn" ? icon.warning : icon.info}</span>
            <div class="health-copy">
              <strong>${esc(check.label)}</strong>
              <span>${esc(check.detail)}</span>
            </div>
            ${check.action ? `<button class="btn subtle small" data-action="navigate" data-page="${esc(check.action.page)}">${esc(check.action.label)}</button>` : ""}
          </div>`).join("")}
      </div>
      <div class="health-actions">
        <button class="btn primary" data-action="test-connection" ${state.connectionBusy ? "disabled" : ""}>${icon.spark} ${state.connectionBusy ? t("Testando...") : t("Testar conexão")}</button>
        <button class="btn ghost" data-action="open-logs">${icon.history} ${t("Ver logs")}</button>
        <button class="btn ghost" data-action="download-support">${icon.download} ${t("Pacote de suporte")}</button>
      </div>
      ${connectionResultHtml()}
    </div>`;
}

function updaterBridge() {
  return window.orbe?.updater ?? null;
}

function updaterReasonText(reason) {
  if (reason === "portable") {
    return t("Você está usando a versão portátil. Baixe a nova versão pelo GitHub; seus dados em %APPDATA% são preservados.");
  }
  if (reason === "dev") return t("A atualização automática só funciona na versão instalada.");
  if (reason === "platform") return t("A atualização automática está disponível apenas para Windows.");
  return t("O modo standalone não instala atualizações; use o aplicativo para Windows.");
}

function updaterStatusHtml() {
  const updater = state.updater;
  const current = updater?.currentVersion || state.status?.gateway?.version || "";
  if (!updater || !updater.supported) {
    return `
      <div class="connection-result" role="status">
        <span class="connection-icon">${icon.info}</span>
        <div>
          <strong>${t("Atualização automática indisponível neste modo.")}</strong>
          <span>${esc(updaterReasonText(updater?.reason))}</span>
          <span>${esc(t("Versão atual: {version}.", { version: current }))}</span>
        </div>
      </div>`;
  }
  const status = updater.status || "idle";
  const version = updater.version || "";
  const percent = Math.max(0, Math.min(100, Math.round(Number(updater.percent) || 0)));
  const tone = status === "error" ? "danger" : (status === "downloaded" || status === "not-available") ? "success" : "";
  let text = "";
  if (status === "checking") text = t("Verificando atualizações…");
  else if (status === "available") text = t("Versão {version} disponível.", { version });
  else if (status === "downloading") text = t("Baixando atualização… {percent}%", { percent });
  else if (status === "downloaded") text = t("Versão {version} pronta para instalar.", { version });
  else if (status === "not-available") text = t("Você já está na versão mais recente.");
  else if (status === "error") text = updater.error || t("Não consegui verificar atualizações.");
  else text = updater.enabled ? t("Atualização automática ativada.") : t("Atualização automática desativada.");
  const progress = status === "downloading"
    ? `<div class="progress-track updater-progress"><div class="progress-fill" style="width:${percent}%"></div></div>`
    : "";
  const actions = [];
  if (status === "available") {
    actions.push(`<button class="btn primary small" data-action="download-app-update">${icon.download} ${t("Baixar atualização")}</button>`);
  }
  if (status === "downloaded") {
    actions.push(`<button class="btn primary small" data-action="install-app-update">${icon.refresh} ${t("Reiniciar e instalar")}</button>`);
  }
  actions.push(`<button class="btn ghost small" data-action="check-app-update" ${state.updaterBusy || status === "downloading" ? "disabled" : ""}>${icon.download} ${t("Verificar agora")}</button>`);
  return `
    <div class="connection-result ${tone}" role="status">
      <span class="connection-icon">${status === "error" ? icon.warning : status === "downloaded" ? icon.check : icon.download}</span>
      <div>
        <strong>${esc(text)}</strong>
        <span>${esc(t("Versão atual: {version}.", { version: current }))}</span>
        ${progress}
        <div class="hero-actions updater-actions">${actions.join("")}</div>
      </div>
    </div>`;
}

function updateBanner() {
  const updater = state.updater;
  if (updater?.supported) {
    const version = updater.version || "";
    if (updater.status === "downloaded" && state.updateDismissed !== version) {
      return `
        <div class="update-banner" role="status">
          <span class="update-banner-icon">${icon.download}</span>
          <div class="update-banner-copy">
            <strong>${esc(t("Orbe Studio {version} pronta para instalar", { version }))}</strong>
            <span>${esc(t("A atualização será instalada quando você reiniciar."))}</span>
          </div>
          <button class="btn primary small" data-action="install-app-update">${t("Reiniciar e instalar")}</button>
          <button class="icon-btn" data-action="dismiss-update" data-version="${esc(version)}" title="${t("Dispensar aviso")}" aria-label="${t("Dispensar aviso")}">${icon.close}</button>
        </div>`;
    }
    if (updater.status === "downloading") {
      const percent = Math.max(0, Math.min(100, Math.round(Number(updater.percent) || 0)));
      return `
        <div class="update-banner" role="status">
          <span class="update-banner-icon">${icon.download}</span>
          <div class="update-banner-copy">
            <strong>${esc(t("Baixando atualização… {percent}%", { percent }))}</strong>
            <div class="progress-track update-banner-progress"><div class="progress-fill" style="width:${percent}%"></div></div>
          </div>
        </div>`;
    }
    if (updater.status === "available" && updater.enabled === false) {
      return `
        <div class="update-banner" role="status">
          <span class="update-banner-icon">${icon.download}</span>
          <div class="update-banner-copy">
            <strong>${esc(t("Orbe Studio {version} disponível", { version }))}</strong>
            <span>${esc(t("A atualização é opcional.", { current: updater.currentVersion }))}</span>
          </div>
          <button class="btn primary small" data-action="download-app-update">${t("Baixar atualização")}</button>
        </div>`;
    }
    return "";
  }

  const update = state.update;
  const latest = update?.latest;
  if (!update?.updateAvailable || !latest?.url) return "";
  const version = latest.appVersion || latest.tag;
  if (state.updateDismissed === version) return "";
  return `
    <div class="update-banner" role="status">
      <span class="update-banner-icon">${icon.download}</span>
      <div class="update-banner-copy">
        <strong>${esc(t("Orbe Studio {version} disponível", { version }))}</strong>
        <span>${esc(t("Você está na {current}. A atualização é opcional.", { current: update.currentVersion }))}</span>
      </div>
      <a class="btn primary small" href="${esc(latest.url)}" target="_blank" rel="noreferrer">${t("Ver no GitHub")}</a>
      <button class="icon-btn" data-action="dismiss-update" data-version="${esc(version)}" title="${t("Dispensar aviso")}" aria-label="${t("Dispensar aviso")}">${icon.close}</button>
    </div>`;
}

function refreshUpdaterViews() {
  const slot = $("#updater-status-slot");
  if (slot) slot.innerHTML = updaterStatusHtml();
  const banner = $("#update-banner-slot");
  if (banner) banner.innerHTML = updateBanner();
}

async function initUpdater() {
  if (state.updaterInitialized) return;
  state.updaterInitialized = true;
  const bridge = updaterBridge();
  if (!bridge) {
    state.updater = {
      supported: false,
      reason: "browser",
      currentVersion: state.status?.gateway?.version || ""
    };
    refreshUpdaterViews();
    return;
  }
  try {
    state.updater = await bridge.getStatus();
    state.updaterUnsubscribe = bridge.onStatus((status) => {
      state.updater = status;
      refreshUpdaterViews();
    });
    const snapshot = await bridge.setEnabled(state.settings?.autoUpdate !== false);
    if (snapshot?.supported !== undefined) state.updater = snapshot;
  } catch (error) {
    state.updater = {
      supported: false,
      reason: "error",
      error: error.message,
      currentVersion: state.status?.gateway?.version || ""
    };
  }
  refreshUpdaterViews();
}

async function checkAppUpdate() {
  const bridge = updaterBridge();
  if (!bridge) {
    await checkForUpdate();
    return;
  }
  if (state.updaterBusy) return;
  state.updaterBusy = true;
  refreshUpdaterViews();
  try {
    const result = await bridge.check();
    if (result?.status && typeof result.status === "object") state.updater = result.status;
    if (!result?.ok) {
      toast(result?.error || t("Não consegui verificar atualizações."), true);
    } else if (result.status?.status === "not-available") {
      toast(t("Você já está na versão mais recente."));
    } else if (result.status?.status === "available") {
      toast(t("Nova versão {version} disponível.", { version: result.status.version }));
    }
  } catch (error) {
    toast(error.message, true);
  } finally {
    state.updaterBusy = false;
    refreshUpdaterViews();
  }
}

async function downloadAppUpdate() {
  const bridge = updaterBridge();
  if (!bridge || state.updaterBusy) return;
  state.updaterBusy = true;
  refreshUpdaterViews();
  try {
    const result = await bridge.download();
    if (result?.status && typeof result.status === "object") state.updater = result.status;
    if (!result?.ok) toast(result?.error || t("Não consegui baixar a atualização."), true);
  } catch (error) {
    toast(error.message, true);
  } finally {
    state.updaterBusy = false;
    refreshUpdaterViews();
  }
}

function installAppUpdate() {
  const bridge = updaterBridge();
  if (!bridge) return;
  const version = state.updater?.version || state.updater?.currentVersion || "";
  openConfirm({
    title: t("Instalar atualização?"),
    message: t("O Orbe Studio vai fechar e instalar a versão {version}. Seus perfis e configurações ficam salvos.", { version }),
    confirmLabel: t("Instalar agora"),
    confirmTone: "primary",
    iconHtml: icon.download,
    onConfirm: async () => {
      const result = await bridge.install();
      if (!result?.ok) toast(result?.error || t("Não consegui instalar a atualização."), true);
    }
  });
}

function updateResultHtml() {
  const update = state.update;
  if (!update) {
    return `<p class="card-note">${t("Verifica manualmente as releases no GitHub. Nada é enviado sem você clicar.")}</p>`;
  }
  if (!update.ok) {
    return `
      <div class="connection-result danger" role="status">
        <span class="connection-icon">${icon.warning}</span>
        <div>
          <strong>${t("Não consegui verificar atualizações.")}</strong>
          <span>${esc(update.error || "")}</span>
        </div>
      </div>`;
  }
  if (update.updateAvailable) {
    return `
      <div class="connection-result success" role="status">
        <span class="connection-icon">${icon.download}</span>
        <div>
          <strong>${esc(t("Nova versão {version} disponível.", { version: update.latest?.appVersion || update.latest?.tag }))}</strong>
          <span>${esc(t("Versão atual: {version}.", { version: update.currentVersion }))}</span>
        </div>
      </div>`;
  }
  return `
    <div class="connection-result success" role="status">
      <span class="connection-icon">${icon.check}</span>
      <div>
        <strong>${t("Você já está na versão mais recente.")}</strong>
        <span>${esc(t("Versão atual: {version}.", { version: update.currentVersion }))}</span>
      </div>
    </div>`;
}

function refreshDiagnosticsView() {
  if (state.page === "dashboard" || state.page === "settings") render();
}

async function testConnection() {
  if (state.connectionBusy) return;
  state.connectionBusy = true;
  state.connection = null;
  refreshDiagnosticsView();
  try {
    state.connection = await api("/api/connection/test", { method: "POST" });
    toast(
      state.connection.ok
        ? t("Conexão ok em {time}.", { time: formatLatency(state.connection.elapsedMs) })
        : (state.connection.error || t("A conexão falhou.")),
      !state.connection.ok
    );
  } catch (error) {
    state.connection = { ok: false, error: error.message, elapsedMs: 0 };
    toast(error.message, true);
  } finally {
    state.connectionBusy = false;
    refreshDiagnosticsView();
  }
}

async function checkForUpdate() {
  if (state.updateBusy) return;
  state.updateBusy = true;
  refreshDiagnosticsView();
  try {
    state.update = await api("/api/update-check?force=1");
    if (!state.update.ok) {
      toast(state.update.error || t("Não consegui verificar atualizações."), true);
    } else if (state.update.updateAvailable) {
      toast(t("Nova versão {version} disponível.", {
        version: state.update.latest?.appVersion || state.update.latest?.tag
      }));
    } else {
      toast(t("Você já está na versão mais recente."));
    }
  } catch (error) {
    state.update = {
      ok: false,
      currentVersion: state.status?.gateway?.version ?? "",
      latest: null,
      updateAvailable: false,
      error: error.message
    };
    toast(error.message, true);
  } finally {
    state.updateBusy = false;
    refreshDiagnosticsView();
  }
}

function logFilteredEntries() {
  const entries = (state.logsFull ?? state.logs ?? []).slice();
  if (state.logFilter === "all") return entries;
  return entries.filter((entry) => entry.level === state.logFilter);
}

function logText(entries = logFilteredEntries()) {
  return entries
    .map((entry) => `${new Date(entry.at).toISOString()} [${entry.level}] ${localizeLog(entry.message)}`)
    .join("\n");
}

function logsModalBody() {
  const entries = logFilteredEntries().slice().reverse();
  const filters = [
    ["all", t("Todos")],
    ["info", t("Informações")],
    ["warn", t("Avisos")],
    ["error", t("Erros")]
  ];
  return `
    <div class="logs-toolbar">
      <div class="segmented" role="group" aria-label="${t("Filtrar logs")}">
        ${filters.map(([id, label]) => `<button class="${state.logFilter === id ? "active" : ""}" data-action="filter-logs" data-filter="${id}">${esc(label)}</button>`).join("")}
      </div>
      <span class="logs-count">${countText(entries.length, "evento", "eventos")}</span>
    </div>
    ${entries.length === 0
      ? `<div class="empty-state"><strong>${t("Nenhum log com este filtro.")}</strong></div>`
      : `<div class="log-list logs-modal-list">${entries.map((entry) => `
          <div class="log-row ${esc(entry.level)}">
            <span class="log-time">${esc(formatTime(entry.at))}</span>
            <span class="log-message">${esc(localizeLog(entry.message))}</span>
          </div>`).join("")}</div>`}`;
}

function logsModalFooter() {
  return `
    <button class="btn ghost" data-action="copy-logs">${icon.copy} ${t("Copiar logs")}</button>
    <button class="btn ghost" data-action="download-logs">${icon.download} ${t("Baixar logs")}</button>
    <button class="btn primary" data-action="close-modal">${t("Fechar")}</button>`;
}

function renderLogsModal() {
  const modal = $("#modal");
  if (!modal?.open) return;
  const body = $("#modal-body");
  if (body) body.innerHTML = logsModalBody();
  const footer = modal.querySelector(".modal-footer");
  if (footer) footer.innerHTML = logsModalFooter();
}

async function openLogsModal() {
  try {
    const data = await api("/api/logs?limit=300");
    state.logsFull = data?.logs ?? [];
  } catch (error) {
    state.logsFull = state.logs ?? [];
    toast(error.message, true);
  }
  state.logFilter = "all";
  openModal({
    title: t("Logs do gateway"),
    subtitle: t("Últimos eventos locais. Nada é enviado para a internet."),
    iconHtml: icon.history,
    wide: true,
    body: logsModalBody(),
    footer: logsModalFooter()
  });
}

async function copyLogs() {
  const entries = logFilteredEntries();
  if (entries.length === 0) {
    toast(t("Nenhum log com este filtro."), true);
    return;
  }
  await copyText(logText(entries));
}

function downloadTextFile(filename, text, type = "text/plain") {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadLogs() {
  const entries = logFilteredEntries();
  if (entries.length === 0) {
    toast(t("Nenhum log com este filtro."), true);
    return;
  }
  downloadTextFile(
    `orbe-studio-logs-${new Date().toISOString().slice(0, 10)}.txt`,
    `${logText(entries)}\n`
  );
  toast(t("Logs baixados."));
}

async function downloadSupportBundle() {
  await downloadApiFile(
    "/api/support",
    "orbe-studio-support.json",
    "Não consegui baixar o pacote de suporte."
  );
  toast(t("Pacote de suporte baixado."));
}

function normalizeForSearch(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function paletteItems() {
  const pageIcons = {
    dashboard: icon.spark,
    agents: icon.chat,
    models: icon.cpu,
    library: icon.box,
    viewer: icon.image,
    power: icon.sliders,
    chat: icon.chat,
    creator: icon.edit,
    tools: icon.box,
    settings: icon.sliders
  };
  const pages = Object.entries(PAGE_TITLES).map(([page, label]) => ({
    id: `page:${page}`,
    group: "pages",
    label,
    icon: pageIcons[page] ?? icon.chevron,
    run: () => navigate(page)
  }));
  const actions = [
    { id: "action:refresh", label: "Atualizar dados", icon: icon.refresh, run: () => refreshAll() },
    { id: "action:test", label: "Testar conexão", icon: icon.spark, run: () => testConnection() },
    { id: "action:update", label: "Verificar atualizações", icon: icon.download, run: () => checkForUpdate() },
    { id: "action:logs", label: "Ver logs", icon: icon.history, run: () => openLogsModal() },
    { id: "action:support", label: "Baixar pacote de suporte", icon: icon.download, run: () => downloadSupportBundle() },
    { id: "action:backup", label: "Fazer backup agora", icon: icon.download, run: () => runAutoBackupNow() },
    { id: "action:download-backup", label: "Baixar backup", icon: icon.download, run: () => downloadBackup() },
    { id: "action:restore", label: "Restaurar backup", icon: icon.upload, run: () => openRestoreModal() },
    { id: "action:backup-folder", label: "Abrir pasta de backups", icon: icon.box, run: () => openBackupFolder() },
    { id: "action:wizard", label: "Assistente de configuração", icon: icon.spark, run: () => openWizard("welcome") },
    { id: "action:help", label: "Ajuda rápida", icon: icon.help, run: () => openHelpModal() },
    { id: "action:theme", label: "Alternar tema", icon: icon.spark, run: () => toggleTheme() }
  ].map((entry) => ({ ...entry, group: "actions" }));
  return [...pages, ...actions];
}

function paletteFiltered() {
  const query = normalizeForSearch($("#palette-input")?.value ?? "");
  return paletteItems().filter((entry) => {
    if (!query) return true;
    return normalizeForSearch(`${t(entry.label)} ${entry.label} ${entry.id}`).includes(query);
  });
}

function renderPalette() {
  const list = $("#palette-list");
  if (!list) return;
  const entries = paletteFiltered();
  state.paletteIndex = Math.min(Math.max(0, state.paletteIndex), Math.max(0, entries.length - 1));
  if (entries.length === 0) {
    list.innerHTML = `<div class="palette-empty">${t("Nenhum comando encontrado.")}</div>`;
    return;
  }
  let lastGroup = "";
  list.innerHTML = entries.map((entry, index) => {
    const groupLabel = entry.group === "pages" ? t("Páginas") : t("Ações");
    const heading = groupLabel !== lastGroup
      ? `<div class="palette-group">${esc(groupLabel)}</div>`
      : "";
    lastGroup = groupLabel;
    return `${heading}
      <button class="palette-item ${index === state.paletteIndex ? "active" : ""}" data-action="palette-run" data-palette="${esc(entry.id)}">
        <span class="palette-icon">${entry.icon}</span>
        <span class="palette-label">${esc(t(entry.label))}</span>
        ${entry.group === "pages" ? `<span class="palette-hint">${t("Página")}</span>` : ""}
      </button>`;
  }).join("");
  list.querySelector(".palette-item.active")?.scrollIntoView({ block: "nearest" });
}

function openPalette() {
  if (state.ageGateOpen || state.ageBlocked) return;
  const dialog = $("#palette");
  if (!dialog) return;
  state.paletteIndex = 0;
  if (!dialog.open) dialog.showModal();
  const input = $("#palette-input");
  if (input) {
    input.value = "";
    window.requestAnimationFrame(() => input.focus());
  }
  renderPalette();
}

function closePalette() {
  const dialog = $("#palette");
  if (dialog?.open) dialog.close();
}

async function runPaletteEntry(id) {
  const entry = paletteItems().find((item) => item.id === id);
  if (!entry) return;
  closePalette();
  await entry.run();
}

async function toggleTheme() {
  const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
  applyTheme(next);
  if (state.settings) state.settings.theme = next;
  if (state.status?.settings) state.status.settings.theme = next;
  try {
    const result = await api("/api/settings", { method: "PUT", body: { theme: next } });
    state.settings = result.settings;
    if (state.status?.settings) state.status.settings = result.settings;
  } catch {
    // O tema local continua valendo mesmo se o gateway não conseguir salvar.
  }
  toast(next === "light" ? t("Tema claro ativado.") : t("Tema escuro ativado."));
  render();
}

/* ------------------------------- Páginas ------------------------------- */

function qualityCard() {
  const summary = state.metrics?.summary;
  const memory = state.metrics?.memory;
  const samples = summary?.count ?? 0;
  const turns = memoryTurnsTotal();
  const withMemory = profilesWithMemory();

  return `
    <div class="card mb-20">
      <div class="card-head">
        <div>
          <h2>${t("Qualidade e desempenho")}</h2>
          <p>${t("Métricas locais das últimas respostas. Nenhum texto de conversa é guardado aqui.")}</p>
        </div>
        <button class="icon-btn" data-action="refresh-metrics" title="${t("Atualizar métricas")}" aria-label="${t("Atualizar métricas")}">${icon.refresh}</button>
      </div>
      <div class="quality-grid">
        <div class="quality-item">
          <span>${t("Latência típica")}</span>
          <strong>${samples ? formatLatency(summary.p50Ms) : t("Sem dados")}</strong>
          <small>${samples ? t("p95 {value}", { value: formatLatency(summary.p95Ms) }) : t("Envie uma mensagem de teste")}</small>
        </div>
        <div class="quality-item">
          <span>${t("Velocidade")}</span>
          <strong>${samples && summary.avgTokensPerSecond ? `${formatNumber(summary.avgTokensPerSecond)} tok/s` : t("Sem dados")}</strong>
          <small>${samples ? countText(samples, "resposta medida", "respostas medidas") : t("Ainda não há respostas medidas")}</small>
        </div>
        <div class="quality-item">
          <span>${t("Memória do app")}</span>
          <strong>${memory?.rssMb ? `${formatNumber(memory.rssMb)} MB` : t("Sem dados")}</strong>
          <small>${memory?.heapUsedMb ? t("heap {value} MB", { value: formatNumber(memory.heapUsedMb) }) : t("Uso do processo local")}</small>
        </div>
        <div class="quality-item">
          <span>${t("Memória resumida")}</span>
          <strong>${formatNumber(turns)}</strong>
          <small>${withMemory ? countText(withMemory, "personagem com resumo", "personagens com resumo") : t("Nenhum resumo ainda")}</small>
        </div>
      </div>
    </div>`;
}

function renderDashboard() {
  const gateway = state.status?.gateway;
  const provider = state.status?.provider;
  const stores = state.profiles.length;
  const histories = totalHistory();
  const active = activeAgentsCount();
  const mode = gateway?.mode ?? "mock";
  const isOllama = mode === "ollama";
  const isCloud = mode === "openai" || mode === "gemini";
  const providerReady = Boolean(provider?.online);
  const providerName = modeLabel();
  const client = clientInfo();
  const tokenInfo = gatewayTokenInfo();
  const defaultModel = isCloud
    ? (provider?.model || t("Não definido"))
    : (modelDefault() || t("Não definido"));

  const heroChip = isCloud
    ? (providerReady
      ? `<span class="hero-chip-icon">${icon.check}</span><div class="hero-chip-copy"><strong>${esc(t("{provider} conectado", { provider: providerName }))}</strong><span>${esc(defaultModel)}</span></div>`
      : `<span class="hero-chip-icon">${icon.warning}</span><div class="hero-chip-copy"><strong>${esc(t("{provider} offline", { provider: providerName }))}</strong><span>${t("Confira a chave e a conexão")}</span></div>`)
    : isOllama
      ? (providerReady
        ? `<span class="hero-chip-icon">${icon.check}</span><div class="hero-chip-copy"><strong>${t("Ollama conectado")}</strong><span>${esc(defaultModel)}</span></div>`
        : `<span class="hero-chip-icon">${icon.warning}</span><div class="hero-chip-copy"><strong>${t("Ollama offline")}</strong><span>${t("Abra o Ollama para conversar")}</span></div>`)
      : `<span class="hero-chip-icon">${icon.spark}</span><div class="hero-chip-copy"><strong>${t("Modo de teste ativo")}</strong><span>${t("Sem modelo conectado")}</span></div>`;

  const agentRows = state.profiles.map((profile) => `
    <button class="agent-row" data-action="agent-chat" data-profile="${esc(profile.id)}">
      ${avatarHtml(profile, true)}
      <div class="agent-row-copy">
        <strong>${esc(profile.name)}</strong>
        <span>${esc(t(presetById(profile.preset)?.name ?? "Equilibrado"))} · ${countText(profile.historyCount, "mensagem", "mensagens")}</span>
      </div>
      <span class="badge ${isAgentActive(profile.id) ? "success" : ""}">${isAgentActive(profile.id) ? t("No jogo") : t("Pronta")}</span>
      <span class="agent-row-arrow" aria-hidden="true">${icon.chevron}</span>
    </button>`).join("");

  return `
    <div id="update-banner-slot">${updateBanner()}</div>
    <section class="hero">
      <div class="hero-copy">
        <span class="eyebrow">${icon.spark} Orbe Studio</span>
        <h2>${t("Sua companheira. Seu modelo.")}<br><em>${t("Suas regras.")}</em></h2>
        <p>${t("Um estúdio local para escolher modelos, ajustar o ritmo de cada agente e testar conversas antes de entrar no jogo. Local por padrão, sem conta e sem tokens.")}</p>
        <div class="hero-actions">
          <button class="btn primary" data-action="navigate" data-page="chat">${icon.chat} ${t("Abrir conversa")}</button>
          <button class="btn ghost" data-action="navigate" data-page="models">${icon.cpu} ${t("Ver modelos")}</button>
        </div>
      </div>
      <div class="hero-visual" aria-hidden="true">
        <div class="orb orb-ring"></div>
        <div class="orb orb-main"></div>
        <div class="hero-chip" id="hero-chip">${heroChip}</div>
      </div>
    </section>

    <div class="stats">
      <div class="stat">
        <span class="stat-label">${t("Backend")}</span>
        <div class="stat-value">${esc(isCloud ? providerName : isOllama ? "Ollama" : t("Teste"))}<small>${isCloud ? (providerReady ? t("online") : t("offline")) : isOllama ? (providerReady ? t("online") : t("offline")) : t("sem IA")}</small></div>
        <span class="stat-note">${isCloud ? t("Respostas geradas na nuvem") : isOllama ? t("Respostas geradas no seu PC") : t("Valida o protocolo local")}</span>
      </div>
      <div class="stat">
        <span class="stat-label">${isCloud ? t("Modelo do provedor") : t("Modelo padrão")}</span>
        <div class="stat-value" style="font-size:15px">${esc(defaultModel)}</div>
        <span class="stat-note">${isCloud ? t("Definido em Configurações") : explicitDefaultModel() ? t("Definido na aba Modelos") : (defaultModel !== t("Não definido") ? t("Padrão do config.json") : t("Defina na aba Modelos"))}</span>
      </div>
      <div class="stat">
        <span class="stat-label">${t("Agentes ativos")}</span>
        <div class="stat-value" data-live="agents">${active}<small>${t("no jogo")}</small></div>
        <span class="stat-note">${countText(stores, "personagem configurado", "personagens configurados")}</span>
      </div>
      <div class="stat">
        <span class="stat-label">${t("Memória local")}</span>
        <div class="stat-value" data-live="history">${histories}<small>${plural(histories, "mensagem", "mensagens")}</small></div>
        <span class="stat-note">${t("No ar há {duration}", { duration: formatDuration(gateway?.uptimeSeconds ?? 0) })}</span>
      </div>
    </div>

    ${qualityCard()}

    ${healthCard()}

    <div class="card mb-20">
      <div class="card-head">
        <div>
          <h2>${t("Conectar ao JennyAI")}</h2>
          <p>${t("Use este endereço no <code>config/jennyai.json</code> com o jogo fechado.")}</p>
        </div>
        <span class="badge ${client.connected ? "success" : ""}" id="addon-badge">${client.connected ? icon.check : icon.info} ${client.connected ? t("Addon conectado") : t("Aguardando o addon")}</span>
      </div>
      <div class="base-url">
        <code id="base-url-value">${esc(baseUrl())}</code>
        <button class="icon-btn" data-action="copy" data-copy="${esc(baseUrl())}" title="${t("Copiar endereço")}" aria-label="${t("Copiar endereço")}">${icon.copy}</button>
      </div>
      ${gatewayTokenBox()}
      <div class="addon-status ${client.connected ? "online" : ""}" id="addon-status">
        <span class="dot ${client.connected ? "ok" : "dot-idle"}"></span>
        <div class="addon-status-copy">
          <strong>${client.seen ? t("Última chamada {when} ({route}).", { when: client.when, route: client.route }) : t("Nenhuma chamada do addon ainda.")}</strong>
          <span>${client.seen ? t("Total de chamadas: {count}.", { count: formatNumber(client.requests) }) : t("Abra o jogo para testar a conexão.")}</span>
        </div>
      </div>
      <ol class="steps">
        <li>${t("Abra <code>config/jennyai.json</code> na pasta do JennyAI.")}</li>
        <li>${tokenInfo.configured
          ? t("Defina <code>baseUrl</code> com o endereço acima e cole o token em <code>gameKey</code>.")
          : t("Defina <code>baseUrl</code> com o endereço acima e deixe <code>gameKey</code> vazio.")}</li>
        <li>${t("Deixe <code>voiceId</code> como <code>orbe</code> para ouvir as falas com a voz local; desde o addon 2.2.3, vazio também usa <code>orbe</code>. Use <code>enableVoice: false</code> para desligar.")}</li>
        <li>${t("Entre no mundo e converse com qualquer personagem.")}</li>
      </ol>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-head">
          <div>
            <h2>${t("Seus agentes")}</h2>
            <p>${t("Cada personagem tem modelo, potência e histórico próprios.")}</p>
          </div>
          <button class="btn subtle small" data-action="navigate" data-page="agents">${t("Gerenciar")}</button>
        </div>
        <div class="agent-list">${agentRows}</div>
      </div>
      <div class="card">
        <div class="card-head">
          <div>
            <h2>${t("Atividade recente")}</h2>
            <p>${t("Eventos do gateway neste computador.")}</p>
          </div>
          <button class="icon-btn" data-action="refresh" title="${t("Atualizar")}" aria-label="${t("Atualizar")}">${icon.refresh}</button>
        </div>
        ${logRows(7)}
      </div>
    </div>`;
}

function renderAgents() {
  const cards = state.profiles.map((profile) => {
    const preset = presetById(profile.preset);
    const active = isAgentActive(profile.id);
    return `
      <article class="agent-card">
        <div class="agent-top">
          ${avatarHtml(profile)}
          <div class="agent-id">
            <h3>${esc(profile.name)}</h3>
            <p>${esc(t(profile.tagline || "Personagem do JennyAI"))}</p>
          </div>
          <span class="badge ${active ? "success" : ""}">${active ? t("No jogo") : t("Pronta")}</span>
        </div>
        <div class="agent-meta">
          <div class="meta-row"><span>${t("Modelo")}</span><strong title="${esc(modelLabel(profile))}">${esc(modelLabel(profile))}</strong></div>
          <div class="meta-row"><span>${t("Potência")}</span><strong>${esc(t(preset?.name ?? "Equilibrado"))}</strong></div>
          ${profile.appliedPack ? `<div class="meta-row"><span>${t("Pacote")}</span><strong class="apply-meta" title="${esc(t("Pacote aplicado"))}">${esc(appliedPackLabel(profile.appliedPack))}</strong></div>` : ""}
          <div class="meta-row"><span>${t("Histórico")}</span><strong>${countText(profile.historyCount, "mensagem", "mensagens")}</strong></div>
          ${(profile.memory?.turns ?? 0) > 0 ? `<div class="meta-row"><span>${t("Memória")}</span><strong>${countText(profile.memory.turns, "fala resumida", "falas resumidas")}</strong></div>` : ""}
          <div class="meta-row"><span>${t("Última vez")}</span><strong>${profile.lastSeenAt ? timeAgo(profile.lastSeenAt) : t("nunca usada")}</strong></div>
        </div>
        <div class="agent-actions">
          <button class="btn primary small" data-action="edit-agent" data-profile="${esc(profile.id)}">${t("Configurar")}</button>
          <button class="btn ghost small" data-action="agent-chat" data-profile="${esc(profile.id)}">${t("Conversar")}</button>
          ${profile.appliedPack ? `<button class="icon-btn" data-action="revert-pack" data-profile="${esc(profile.id)}" title="${t("Reverter pacote")}" aria-label="${esc(t("Reverter pacote de {name}", { name: profile.name }))}">${icon.undo}</button>` : ""}
          <button class="icon-btn" data-action="open-history" data-profile="${esc(profile.id)}" title="${t("Ver histórico")}" aria-label="${t("Ver histórico de {name}", { name: profile.name })}">${icon.history}</button>
        </div>
      </article>`;
  }).join("");

  return `
    ${pageHead(t("Personagens"), t("Agentes"), t("Modelo, potência e memória separados para cada personagem."), `
      <span class="badge accent">${countText(state.profiles.length, "personagem", "personagens")}</span>
      <button class="btn ghost" data-action="navigate" data-page="chat">${icon.chat} ${t("Abrir conversa")}</button>
    `)}
    <div class="agent-grid">${cards || `<div class="empty-state"><strong>${t("Nenhum agente ainda")}</strong><p>${t("Entre no jogo para que o JennyAI crie os primeiros perfis.")}</p></div>`}</div>
    <div class="hint-box mt-20">
      <strong>${t("Como funciona:")}</strong> ${t("o modelo define a qualidade das respostas; a potência controla contexto, tamanho e velocidade.")}
      ${t("O histórico de cada personagem fica neste computador e pode ser apagado sem afetar o jogo.")}
    </div>`;
}

function keepAliveOptions(selected) {
  const options = [
    ["", t("Usar o preset")],
    ["0", t("Descarregar ao terminar")],
    ["5m", t("5 minutos")],
    ["10m", t("10 minutos")],
    ["30m", t("30 minutos")],
    ["1h", t("1 hora")],
    ["-1", t("Para sempre")]
  ];
  return options.map(([value, label]) => (
    `<option value="${value}" ${value === selected ? "selected" : ""}>${label}</option>`
  )).join("");
}

function renderOllamaManager() {
  const data = state.ollama ?? {
    online: Boolean(state.models?.online),
    version: "",
    url: state.models?.url || "http://127.0.0.1:11434",
    managed: false,
    canStart: true,
    canStop: false,
    error: state.models?.error || "",
    models: state.models?.models ?? [],
    loaded: [],
    disk: null,
    keepAlive: state.settings?.ollamaKeepAlive || ""
  };
  const online = Boolean(data.online);
  const starting = Boolean(data.starting);
  const stopping = Boolean(data.stopping);
  const busy = state.ollamaBusy || starting || stopping;
  const disk = data.disk ?? {};
  const keepAlive = state.settings?.ollamaKeepAlive ?? data.keepAlive ?? "";
  const statusLabel = starting
    ? t("Iniciando...")
    : stopping
      ? t("Parando...")
      : online
        ? t("Ollama conectado")
        : t("Ollama parado");
  const ownership = data.managed
    ? t("Iniciado pelo Orbe Studio")
    : online
      ? t("Iniciado fora do Orbe Studio")
      : t("Não iniciado");
  const diskLine = `${countText(disk.modelsCount || 0, "modelo instalado", "modelos instalados")} · ${formatBytes(disk.modelsBytes) || "0 B"}`;
  const freeLine = disk.freeBytes ? formatBytes(disk.freeBytes) : "";
  const loaded = Array.isArray(data.loaded) ? data.loaded : [];
  const startButton = !online
    ? `<button class="btn primary" data-action="ollama-start" ${busy ? "disabled" : ""}>${icon.spark} ${starting ? t("Iniciando...") : t("Iniciar Ollama")}</button>`
    : data.managed
      ? `<button class="btn ghost" data-action="ollama-stop" ${busy ? "disabled" : ""}>${icon.stop} ${stopping ? t("Parando...") : t("Parar Ollama")}</button>`
      : "";
  const refreshButton = `<button class="btn ghost" data-action="ollama-refresh" ${busy ? "disabled" : ""}>${icon.refresh} ${t("Atualizar")}</button>`;

  return `
    <div class="card span-2 ollama-manager">
      <div class="card-head">
        <div>
          <h2>${t("Gerenciador do Ollama")}</h2>
          <p>${t("Inicie, pare, baixe e remova modelos sem sair do Orbe Studio.")}</p>
        </div>
        <span class="badge ${online ? "success" : "warn"}">${statusLabel}</span>
      </div>
      <div class="manager-grid">
        <div class="manager-panel">
          <div class="kv"><span>${t("Servidor")}</span><code>${esc(data.url || "http://127.0.0.1:11434")}</code></div>
          <div class="kv"><span>${t("Versão")}</span><span>${esc(data.version || "-")}</span></div>
          <div class="kv"><span>${t("Controle")}</span><span>${esc(ownership)}</span></div>
          <div class="kv"><span>${t("Uso em disco")}</span><span>${esc(diskLine)}</span></div>
          <div class="kv"><span>${t("Espaço livre")}</span><span>${esc(freeLine || "-")}</span></div>
          <div class="hero-actions">${startButton}${refreshButton}</div>
        </div>
        <div class="manager-panel">
          <form data-form="ollama-pull" class="stack">
            <label class="field">
              <span>${t("Baixar modelo")}</span>
              <input name="model" placeholder="qwen2.5:3b" spellcheck="false" autocomplete="off">
              <small class="hint">${t("O download é feito pelo Ollama local, com progresso e opção de cancelar.")}</small>
            </label>
            <button class="btn primary" type="submit" ${busy ? "disabled" : ""}>${icon.download} ${t("Baixar")}</button>
          </form>
          <label class="field mt-14">
            <span>${t("Manter modelo na memória")}</span>
            <select data-change="ollama-keep-alive">${keepAliveOptions(keepAlive)}</select>
            <small class="hint">${t("Tempo que o Ollama mantém o modelo carregado depois da última resposta.")}</small>
          </label>
        </div>
      </div>
      ${data.error && !online ? `<p class="card-note">${esc(data.error)}</p>` : ""}
      ${online && !data.managed ? `<p class="card-note">${t("O Ollama foi iniciado fora do Orbe Studio. Para pará-lo, use o aplicativo ou a bandeja do Windows.")}</p>` : ""}
      ${loaded.length ? `
        <div class="loaded-models">
          <h3>${t("Modelos carregados")}</h3>
          ${loaded.map((model) => `
            <div class="kv">
              <span><code>${esc(model.name)}</code></span>
              <span class="loaded-model-actions">${esc(formatBytes(model.sizeVram || model.size) || "-")}
                <button class="btn ghost small" data-action="unload-model" data-model="${esc(model.name)}">${t("Descarregar")}</button>
              </span>
            </div>`).join("")}
        </div>` : ""}
    </div>`;
}

function renderModels() {
  const mode = providerMode();
  const provider = state.status?.provider ?? {};
  const data = state.models ?? { online: false, models: [], error: t("Ainda não carreguei os modelos.") };
  const models = data.models ?? [];
  const online = Boolean(data.online);
  const providerName = modeLabel();
  const isCloud = mode === "openai" || mode === "gemini";
  const secretKey = mode === "openai"
    ? (state.providers?.openai?.secretProvider ?? "openai")
    : mode;

  if (mode === "mock") {
    return `
      ${pageHead(t("Inteligência local"), t("Modelos"), t("Escolha o cérebro das suas personagens. O Ollama cuida do download e da execução."), `
        <button class="btn ghost" data-action="navigate" data-page="library">${icon.box} ${t("Abrir biblioteca")}</button>
        <button class="btn ghost" data-action="navigate" data-page="settings">${icon.sliders} ${t("Abrir configurações")}</button>
      `)}
      <div class="empty-state">
        <strong>${t("Modo de teste ativo")}</strong>
        <p>${t("O modo de teste não usa modelos. Escolha o Ollama ou configure um provedor de nuvem em Configurações.")}</p>
        <button class="btn primary" data-action="navigate" data-page="settings">${icon.sliders} ${t("Abrir configurações")}</button>
      </div>`;
  }

  const banner = `
    <div class="ollama-banner">
      <span class="badge ${online ? "success" : "warn"}">${esc(online ? t("{provider} conectado", { provider: providerName }) : t("{provider} offline", { provider: providerName }))}</span>
      <div class="ollama-banner-copy">
        <strong>${online ? countText(models.length, "modelo disponível", "modelos disponíveis") : t("Não consegui listar os modelos")}</strong>
        <span>${esc(online ? (data.url || provider.url) : (data.error || provider.error || t("Confira as configurações.")))}</span>
      </div>
      <button class="btn ghost small" data-action="refresh-models">${icon.refresh} ${t("Atualizar")}</button>
    </div>`;

  if (isCloud) {
    const currentModel = provider.model || data.model || "";
    const presetId = mode === "gemini" ? "gemini" : matchCloudPreset(provider.url || data.url);
    const knownFree = new Set(freeModelChoices(presetId).map((model) => model.id));
    const rows = models.map((model) => {
      const isCurrent = model.name === currentModel;
      const isFree = Boolean(model.free) || knownFree.has(model.name);
      return `
        <div class="model-row">
          <div class="model-icon">${icon.spark}</div>
          <div class="model-main">
            <strong>${esc(model.name)}</strong>
            <span>${t("Modelo do provedor")}${isFree ? ` · <span class="badge success">${t("grátis")}</span>` : ""}</span>
          </div>
          <div class="model-actions">
            ${isCurrent
              ? `<span class="badge accent">${t("Em uso")}</span>`
              : `<button class="btn ghost small" data-action="set-cloud-model" data-model="${esc(model.name)}">${t("Usar este modelo")}</button>`}
          </div>
        </div>`;
    }).join("");

    const offlineHelp = !online ? `
      <div class="hint-box mb-20">
        <strong>${t("Não consegui listar os modelos.")}</strong> ${esc(data.error || provider.error || t("Confira a chave e a conexão."))}
        <div class="hero-actions mt-14">
          <button class="btn ghost small" data-action="navigate" data-page="settings">${icon.sliders} ${t("Editar provedor")}</button>
        </div>
      </div>` : "";

    return `
      ${pageHead(t("Inteligência na nuvem"), t("Modelos"), t("Estes modelos vêm do provedor configurado. A nuvem é opcional e o Ollama continua sendo o recomendado."), `
        <button class="btn ghost" data-action="navigate" data-page="settings">${icon.sliders} ${t("Editar provedor")}</button>
      `)}
      ${banner}
      ${offlineHelp}
      <div class="grid-2">
        <div class="card">
          <div class="card-head">
            <div>
              <h2>${t("Modelos do provedor")}</h2>
              <p>${t("Na nuvem, o modelo vale para todas as personagens.")}</p>
            </div>
            <span class="badge ${online ? "success" : ""}">${online ? t("Pronto") : t("offline")}</span>
          </div>
          ${models.length > 0 ? `<div class="model-list">${rows}</div>` : `<div class="empty-state"><strong>${t("Nenhum modelo encontrado")}</strong><p>${t("Confira o endereço, a chave e o nome do modelo nas Configurações.")}</p></div>`}
        </div>
        <div class="stack">
          <div class="hint-box">
            <strong>${t("Nuvem é opcional.")}</strong> ${t("As respostas saem deste PC e podem custar dinheiro. O Ollama continua sendo o recomendado.")}
          </div>
          <div class="card">
            <div class="card-head">
              <div>
                <h2>${t("Configuração atual")}</h2>
                <p>${t("Estes valores vêm do gateway em execução.")}</p>
              </div>
            </div>
            <div class="kv"><span>${t("Provedor")}</span><strong>${esc(providerName)}</strong></div>
            <div class="kv"><span>${t("Modelo")}</span><code>${esc(currentModel || t("Não definido"))}</code></div>
            <div class="kv"><span>${t("Chave da API")}</span><span>${state.secrets?.[secretKey] ? t("Configurada") : t("Não configurada")}</span></div>
            <button class="btn ghost small mt-14" data-action="navigate" data-page="settings">${icon.sliders} ${t("Editar provedor")}</button>
          </div>
        </div>
      </div>`;
  }

  const defaultModel = modelDefault();
  const loadedNames = new Set((state.ollama?.loaded ?? []).map((model) => model.name));
  const offlineHelp = !online ? `
    <div class="hint-box mb-20">
      <strong>${t("O Ollama não está respondendo.")}</strong> ${t("Instale o Ollama e use o botão Iniciar Ollama acima. Se ele já estiver aberto, clique em Atualizar.")}
      ${t("O download é feito pelo Ollama local, com progresso e opção de cancelar.")}
      <div class="base-url mt-14">
        <code>ollama pull qwen2.5:7b</code>
        <button class="icon-btn" data-action="copy" data-copy="ollama pull qwen2.5:7b" title="${t("Copiar comando")}" aria-label="${t("Copiar comando")}">${icon.copy}</button>
      </div>
      <a class="btn ghost small mt-14" href="https://ollama.com/download" target="_blank" rel="noreferrer">${icon.external} ${t("Baixar o Ollama")}</a>
    </div>` : "";

  const rows = models.map((model) => {
    const isDefault = model.name === defaultModel;
    const isLoaded = loadedNames.has(model.name);
    const meta = [model.parameterSize, model.quantization, formatBytes(model.size)].filter(Boolean).join(" · ");
    return `
      <div class="model-row">
        <div class="model-icon">${icon.cpu}</div>
        <div class="model-main">
          <strong>${esc(model.name)}</strong>
          <span>${esc(meta || t("Modelo local"))}</span>
        </div>
        <div class="model-actions">
          ${isLoaded ? `<span class="badge success">${t("Carregado")}</span>` : ""}
          ${isDefault
            ? `<span class="badge accent">${t("Padrão")}</span>`
            : `<button class="btn ghost small" data-action="set-default-model" data-model="${esc(model.name)}">${t("Definir padrão")}</button>`}
          <button class="btn ghost small" data-action="assign-model" data-model="${esc(model.name)}">${t("Atribuir")}</button>
          <button class="btn ghost small" data-action="benchmark-model" data-model="${esc(model.name)}">${t("Benchmark")}</button>
          <button class="icon-btn" data-action="copy" data-copy="ollama run ${esc(model.name)}" title="${t("Copiar comando do Ollama")}" aria-label="${t("Copiar comando do Ollama")}">${icon.copy}</button>
          <button class="icon-btn danger-icon" data-action="remove-model" data-model="${esc(model.name)}" title="${t("Remover modelo")}" aria-label="${t("Remover modelo")}">${icon.trash}</button>
        </div>
      </div>`;
  }).join("");

  const empty = online && models.length === 0 ? `
    <div class="empty-state">
      <strong>${t("O Ollama está online, mas não tem modelos")}</strong>
      <p>${t("Baixe um modelo pelo campo acima. Comece com um modelo pequeno se o seu PC tiver pouca memória.")}</p>
      <div class="base-url">
        <code>ollama pull qwen2.5:7b</code>
        <button class="icon-btn" data-action="copy" data-copy="ollama pull qwen2.5:7b" title="${t("Copiar comando")}" aria-label="${t("Copiar comando")}">${icon.copy}</button>
      </div>
    </div>` : "";

  return `
    ${pageHead(t("Inteligência local"), t("Modelos"), t("Escolha o cérebro das suas personagens. Baixe, remova e teste modelos sem sair do Orbe Studio."), `
      <button class="btn ghost" data-action="navigate" data-page="library">${icon.box} ${t("Abrir biblioteca")}</button>
      <a class="btn ghost" href="https://ollama.com/library" target="_blank" rel="noreferrer">${icon.external} ${t("Catálogo")}</a>
    `)}
    ${banner}
    ${renderOllamaManager()}
    ${offlineHelp}
    <div class="grid-2">
      <div class="card">
        <div class="card-head">
          <div>
            <h2>${t("Modelos instalados")}</h2>
            <p>${t("O padrão vale para agentes sem modelo próprio.")}</p>
          </div>
          <span class="badge ${online ? "success" : ""}">${online ? t("Pronto") : t("offline")}</span>
        </div>
        ${models.length > 0 ? `<div class="model-list">${rows}</div>` : empty || `<div class="empty-state"><strong>${t("Nenhum modelo encontrado")}</strong><p>${t("Abra o Ollama e clique em Atualizar.")}</p></div>`}
      </div>
      <div class="stack">
        <div class="card">
          <div class="card-head">
            <div>
              <h2>${t("Como escolher")}</h2>
              <p>${t("Menos parâmetros costumam significar mais velocidade.")}</p>
            </div>
          </div>
          <div class="kv"><span>${t("PC modesto")}</span><code>qwen2.5:3b</code></div>
          <div class="kv"><span>${t("Equilíbrio")}</span><code>qwen2.5:7b</code></div>
          <div class="kv"><span>${t("Mais qualidade")}</span><code>qwen2.5:14b</code></div>
          <div class="kv"><span>${t("GPU forte")}</span><code>qwen2.5:32b</code></div>
          <p class="card-note">${t("Modelos maiores exigem mais RAM/VRAM e podem demorar na primeira resposta. O preset <strong>Econômico</strong> reduz o contexto para ajudar.")}</p>
        </div>
        <div class="card">
          <div class="card-head">
            <div>
              <h2>${t("Outras famílias")}</h2>
              <p>${t("DeepSeek e Nemotron também rodam pelo Ollama.")}</p>
            </div>
          </div>
          <div class="kv"><span>${t("DeepSeek local")}</span><code>deepseek-r1:1.5b</code></div>
          <div class="kv"><span>${t("Nemotron local")}</span><code>nemotron-mini</code></div>
          <p class="card-note">${t("Modelos de raciocínio podem demorar mais; em PCs de 8 GB, use o preset Econômico.")}</p>
        </div>
        <div class="hint-box">
          <strong>${t("Downloads pelo app.")}</strong> ${t("O Orbe Studio usa o Ollama local para baixar e remover modelos. O espaço em disco é mostrado acima.")}
          ${t("Modelos baixados aparecem como instalados após a atualização.")}
        </div>
      </div>
    </div>`;
}

function renderLibrary() {
  const actions = `
    <span class="badge accent">SFW</span>
    <button class="btn ghost" data-action="refresh-library">${icon.refresh} ${t("Atualizar")}</button>`;
  const data = state.library;

  if (!data) {
    const body = state.libraryError
      ? `<div class="empty-state">
          <strong>${t("Não consegui carregar a biblioteca")}</strong>
          <p>${esc(state.libraryError)}</p>
          <button class="btn primary" data-action="refresh-library">${icon.refresh} ${t("Tentar de novo")}</button>
        </div>`
      : `<div class="empty-state">
          <div class="loading-orb"></div>
          <strong>${t("Carregando a biblioteca...")}</strong>
          <p>${t("Lendo o catálogo local e o estado do Ollama.")}</p>
        </div>`;
    return `${pageHead(t("Biblioteca"), t("Modelos e presets"), t("Sugestões SFW por hardware. Baixe e remova modelos pelo Orbe Studio."), actions)}${body}`;
  }

  const hardware = data.hardware ?? {};
  const gpu = hardware.gpu ?? null;
  const ollama = data.ollama ?? {};
  const totalRamGb = hardware.totalMemoryMb ? Math.round(hardware.totalMemoryMb / 1024) : 0;
  const recommendedModel = libraryModelById(data.recommendation?.modelId);
  const recommendedPreset = libraryPresetById(data.recommendation?.presetId);
  if (!profileById(state.libraryProfile)) {
    state.libraryProfile = state.profiles[0]?.id ?? "jenny";
  }
  const profile = profileById(state.libraryProfile);
  const models = data.models ?? [];
  const presets = data.presets ?? [];
  const currentLibraryPreset = presets.find((item) => libraryPresetInUse(profile, item));
  const currentPresetLabel = currentLibraryPreset
    ? t(currentLibraryPreset.name)
    : t(presetById(profile?.preset)?.name ?? "Equilibrado");
  const recommendedModelName = recommendedModel?.name ?? "";
  const recommendationInUse = Boolean(profile && recommendedPreset && recommendedModelName
    && modelFor(profile) === recommendedModelName
    && libraryPresetInUse(profile, recommendedPreset));

  const modelCards = models.map((model) => {
    const isDefault = modelDefault() === model.name;
    const installedLabel = model.installed
      ? t("Instalado")
      : ollama.online ? t("Não instalado") : t("Não confirmado");
    const installedTone = model.installed ? "success" : ollama.online ? "" : "warn";
    return `
      <article class="library-card ${model.recommended ? "recommended" : ""}">
        <div class="library-card-head">
          <div class="model-icon">${icon.cpu}</div>
          <div class="library-card-title">
            <h3>${esc(model.name)}</h3>
            <span>${esc(model.family)} · ${esc(model.parameters)} · ${formatGb(model.sizeGb)} GB</span>
          </div>
        </div>
        <div class="library-card-status">
          <span class="badge ${installedTone}">${installedLabel}</span>
          ${model.recommended ? `<span class="badge accent">${t("Recomendado para este PC")}</span>` : ""}
        </div>
        <p class="library-desc">${esc(t(model.description))}</p>
        <div class="library-specs">
          <div><span>${t("RAM mínima")}</span><strong>${formatNumber(model.minRamGb)} GB</strong></div>
          <div><span>${t("Contexto")}</span><strong>${formatNumber(model.contextTokens)}</strong></div>
          <div><span>${t("Licença")}</span><strong>${esc(model.license)}</strong></div>
          <div><span>${t("Idiomas")}</span><strong>${esc(modelLanguageLabel(model))}</strong></div>
        </div>
        <div class="library-actions">
          <button class="btn ghost small" data-action="copy" data-copy="${esc(model.pullCommand)}">${icon.copy} ${t("Copiar comando")}</button>
          ${model.installed
            ? (isDefault
              ? `<span class="badge accent">${t("Padrão")}</span>`
              : `<button class="btn ghost small" data-action="set-default-model" data-model="${esc(model.name)}">${t("Definir padrão")}</button>`)
            : `<button class="btn primary small" data-action="pull-model" data-model="${esc(model.name)}">${icon.download} ${t("Baixar")}</button>`}
          ${model.installed
            ? `<button class="btn ghost small" data-action="assign-model" data-model="${esc(model.name)}">${t("Atribuir")}</button>`
            : `<a class="btn ghost small" href="${esc(model.source)}" target="_blank" rel="noreferrer">${icon.external} ${t("Ver no Ollama")}</a>`}
        </div>
      </article>`;
  }).join("");

  const presetCards = presets.map((preset) => {
    const inUse = libraryPresetInUse(profile, preset);
    return `
      <article class="preset-card ${inUse ? "selected" : ""}">
        <div class="preset-head">
          <h3>${esc(t(preset.name))}</h3>
          <span class="badge ${preset.recommended ? "accent" : ""}">${preset.recommended ? t("Recomendado") : "SFW"}</span>
        </div>
        <p class="preset-desc">${esc(t(preset.tagline))}</p>
        <ul class="preset-specs">
          <li><span>${t("Contexto")}</span><strong>${formatNumber(preset.options.numCtx)} tokens</strong></li>
          <li><span>${t("Resposta")}</span><strong>${formatNumber(preset.options.numPredict)} tokens</strong></li>
          <li><span>${t("Criatividade")}</span><strong>${formatTemperature(preset.options.temperature)}</strong></li>
        </ul>
        <p class="library-models">${t("Modelos indicados")}: ${preset.models.map((name) => `<code>${esc(name)}</code>`).join(" ")}</p>
        <button class="btn ${inUse ? "ghost" : "primary"} small" data-action="apply-library-preset" data-profile="${esc(profile?.id ?? "")}" data-preset="${esc(preset.id)}" ${!profile || inUse ? "disabled" : ""}>
          ${inUse ? t("Em uso") : t("Aplicar a {name}", { name: profile?.name ?? "" })}
        </button>
      </article>`;
  }).join("");

  return `
    ${pageHead(t("Biblioteca"), t("Modelos e presets"), t("Sugestões SFW por hardware. O Ollama cuida do download; o app não baixa modelos."), actions)}
    ${!ollama.online ? `<div class="hint-box mb-20">
      <strong>${t("Ollama offline.")}</strong> ${t("A biblioteca mostra o catálogo, mas não consegui confirmar quais modelos estão instalados. Abra o Ollama e atualize.")}
      ${ollama.error ? `<br><span class="card-note">${esc(ollama.error)}</span>` : ""}
    </div>` : ""}
    <div class="card mb-20 library-recommendation">
      <div class="card-head">
        <div>
          <span class="eyebrow">${t("Recomendado para este PC")}</span>
          <h2>${esc(recommendedModel?.name ?? "—")} + ${esc(t(recommendedPreset?.name ?? "Equilibrado"))}</h2>
          <p>${esc(libraryReason(data.recommendation?.reason))}</p>
        </div>
        <span class="badge ${ollama.online ? "success" : "warn"}">${ollama.online ? t("Ollama conectado") : t("Ollama offline")}</span>
      </div>
      <div class="library-hardware">
        <div><span>${t("Memória do sistema")}</span><strong>${totalRamGb ? `${formatNumber(totalRamGb)} GB` : "—"}</strong></div>
        <div><span>${t("Núcleos de CPU")}</span><strong>${formatNumber(hardware.cpuCount ?? 0)}</strong></div>
        <div><span>${t("GPU")}</span><strong>${gpu?.name ? esc(gpu.name) : t("Não detectada")}</strong></div>
        <div><span>${t("VRAM")}</span><strong>${gpu?.vramMb ? `${formatGb(gpu.vramMb / 1024)} GB` : "—"}</strong></div>
        <div><span>${t("Faixa de hardware")}</span><strong>${esc(libraryTierLabel(hardware.tier))}</strong></div>
        <div><span>${t("Modelo sugerido")}</span><strong>${esc(recommendedModel?.name ?? "—")}</strong></div>
        <div><span>${t("Preset sugerido")}</span><strong>${esc(t(recommendedPreset?.name ?? "Equilibrado"))}</strong></div>
      </div>
      <div class="library-recommendation-actions">
        ${recommendedModel ? `<button class="btn ghost small" data-action="copy" data-copy="${esc(recommendedModel.pullCommand)}">${icon.copy} ${t("Copiar comando")}</button>` : ""}
        ${profile && recommendedPreset && recommendedModel ? `<button class="btn ${recommendationInUse ? "ghost" : "primary"} small" data-action="apply-library-recommendation" data-profile="${esc(profile.id)}" data-model="${esc(recommendedModel.name)}" data-preset="${esc(recommendedPreset.id)}" ${recommendationInUse ? "disabled" : ""}>${recommendationInUse ? t("Em uso") : t("Aplicar recomendação a {name}", { name: profile.name })}</button>` : ""}
      </div>
    </div>
    <div class="card mb-20">
      <div class="card-head">
        <div>
          <h2>${t("Modelos recomendados")}</h2>
          <p>${t("Tamanhos aproximados. A RAM mínima é uma estimativa conservadora.")}</p>
        </div>
        <span class="badge">${countText(models.length, "modelo", "modelos")}</span>
      </div>
      <div class="library-grid">${modelCards}</div>
    </div>
    <div class="card mb-20">
      <div class="card-head">
        <div>
          <h2>${t("Presets por hardware")}</h2>
          <p>${t("Aplicam apenas potência e overrides; persona, histórico e regras do jogo não mudam.")}</p>
        </div>
        <div class="field compact-field">
          <select data-change="library-profile" aria-label="${t("Perfil para aplicar o preset")}">
            ${state.profiles.map((item) => `<option value="${esc(item.id)}" ${item.id === profile?.id ? "selected" : ""}>${esc(item.name)}</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="library-hardware library-current">
        <div><span>${t("Perfil")}</span><strong>${esc(profile?.name ?? "—")}</strong></div>
        <div><span>${t("Modelo atual")}</span><strong><code>${esc(modelLabel(profile))}</code></strong></div>
        <div><span>${t("Preset atual")}</span><strong>${esc(currentPresetLabel)}</strong></div>
      </div>
      <div class="preset-grid">${presetCards}</div>
    </div>
    <div class="hint-box">
      <strong>${t("Sem downloads pelo app.")}</strong> ${t("O Orbe Studio não baixa modelos; use o comando copiado no terminal. O Ollama cuida do download e da execução.")}
    </div>`;
}

function renderPowerField(key, label, hint, min, max, step, value, placeholder) {
  return `
    <label class="field">
      <span>${esc(t(label))}</span>
      <input type="number" name="${esc(key)}" min="${min}" max="${max}" step="${step}" value="${value ?? ""}" placeholder="${esc(placeholder ?? "")}">
      <small class="hint" data-hint="${esc(key)}">${esc(t(hint))}${placeholder !== undefined ? ` · ${t("padrão {value}", { value: placeholder })}` : ""}</small>
    </label>`;
}

function recommendationCard(profile) {
  const rec = state.metrics?.recommendation;
  if (!rec) return "";
  const preset = presetById(rec.preset) ?? presetById("balanced");
  const same = profile.preset === rec.preset
    && Object.keys(profile.overrides ?? {}).length === 0;
  const measured = rec.samples > 0
    ? `${countText(rec.samples, "resposta medida", "respostas medidas")} · ${t("média {avg}", { avg: formatLatency(rec.avgMs) })} · p95 ${formatLatency(rec.p95Ms)}`
    : t("Ainda não há respostas medidas; a sugestão usa o hardware.");

  return `
    <div class="card mb-20 recommendation-card">
      <div class="card-head">
        <div>
          <h2>${t("Recomendação para este PC")}</h2>
          <p>${t("Baseada na memória do sistema e nas respostas recentes. Você decide se aplica.")}</p>
        </div>
        <span class="badge accent">${esc(t(preset?.name ?? "Equilibrado"))}</span>
      </div>
      <div class="recommendation-body">
        <div>
          <strong>${esc(recommendationReason(rec.reason))}</strong>
          <p class="card-note">${esc(measured)}</p>
        </div>
        <button class="btn ${same ? "ghost" : "primary"} small" data-action="apply-recommendation" data-profile="${esc(profile.id)}" ${same ? "disabled" : ""}>
          ${same ? t("Já está em uso") : t("Usar {preset}", { preset: t(preset?.name ?? "Equilibrado") })}
        </button>
      </div>
    </div>`;
}

function metricsCard() {
  const samples = (state.metrics?.samples ?? []).slice(-6).reverse();
  const rows = samples.map((sample) => `
    <tr>
      <td>${esc(formatTime(sample.at))}</td>
      <td>${sample.source === "test" ? t("Teste") : t("Jogo")}</td>
      <td class="metrics-model" title="${esc(sample.model)}">${esc(sample.model || "—")}</td>
      <td>${formatLatency(sample.elapsedMs)}</td>
      <td>${sample.outputTokens ? formatNumber(sample.outputTokens) : "—"}</td>
    </tr>`).join("");

  return `
    <div class="card mb-20">
      <div class="card-head">
        <div>
          <h2>${t("Respostas recentes")}</h2>
          <p>${t("Latência e tokens das últimas gerações, sem guardar o texto.")}</p>
        </div>
        ${samples.length ? `<button class="btn ghost small" data-action="clear-metrics">${icon.trash} ${t("Limpar métricas")}</button>` : ""}
      </div>
      ${samples.length
        ? `<div class="metrics-table-wrap">
            <table class="metrics-table">
              <thead><tr><th>${t("Horário")}</th><th>${t("Origem")}</th><th>${t("Modelo")}</th><th>${t("Latência")}</th><th>${t("Tokens")}</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>`
        : `<div class="empty-state"><strong>${t("Nenhuma resposta medida ainda")}</strong><p>${t("Envie uma mensagem de teste ou converse no jogo para começar.")}</p></div>`}
    </div>`;
}

function renderPower() {
  const selectedId = profileById(state.powerAgent) ? state.powerAgent : state.profiles[0]?.id;
  const profile = profileById(selectedId);
  if (!profile) {
    return `${pageHead(t("Desempenho"), t("Potência"), t("Ajuste o equilíbrio entre qualidade, memória e velocidade."))}
      <div class="empty-state"><strong>${t("Nenhum agente disponível")}</strong><p>${t("Entre no jogo para criar os perfis das personagens.")}</p></div>`;
  }

  const activePreset = presetById(profile.preset);
  const options = activePreset?.options ?? {};

  const presetCards = state.presets.map((preset) => {
    const meta = presetMeta(preset.id);
    const selected = preset.id === profile.preset;
    return `
      <label class="preset-card ${selected ? "selected" : ""}">
        <input type="radio" name="preset" value="${esc(preset.id)}" ${selected ? "checked" : ""} aria-label="${esc(t(preset.name))}">
        <div class="preset-head">
          <h3>${esc(t(preset.name))}</h3>
          <span class="badge ${meta.tone}">${esc(meta.badge)}</span>
        </div>
        <p class="preset-desc">${esc(t(preset.tagline))}</p>
        <ul class="preset-specs">
          ${presetSpecs(preset).map(([label, value]) => `<li><span>${esc(label)}</span><strong>${esc(value)}</strong></li>`).join("")}
        </ul>
      </label>`;
  }).join("");

  const advancedFields = OVERRIDE_FIELDS.map((field) => {
    const value = profile.overrides?.[field.key] ?? "";
    const placeholder = options[field.key] ?? "";
    return renderPowerField(field.key, field.label, field.hint, field.min, field.max, field.step, value, placeholder);
  }).join("");

  return `
    ${pageHead(t("Desempenho"), t("Potência"), t("Comece por um preset e ajuste os detalhes só se precisar."), `
      <span class="badge accent">${esc(t("{preset} em uso", { preset: t(activePreset?.name ?? "Equilibrado") }))}</span>
    `)}
    <div class="card mb-20">
      <div class="card-head">
        <div>
          <h2>${t("Escolha o agente")}</h2>
          <p>${t("Cada personagem pode ter um ritmo diferente.")}</p>
        </div>
        <div class="field compact-field">
          <select data-change="power-agent" aria-label="${t("Agente para configurar")}">
            ${state.profiles.map((item) => `<option value="${esc(item.id)}" ${item.id === profile.id ? "selected" : ""}>${esc(item.name)}</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="agent-meta" style="border-bottom:none;padding-bottom:0">
        <div class="meta-row"><span>${t("Modelo atual")}</span><strong>${esc(modelLabel(profile))}</strong></div>
        <div class="meta-row"><span>${t("Histórico")}</span><strong>${countText(profile.historyCount, "mensagem", "mensagens")}</strong></div>
        <div class="meta-row"><span>${t("Memória")}</span><strong>${countText(profile.memory?.turns ?? 0, "fala resumida", "falas resumidas")}</strong></div>
      </div>
    </div>

    ${recommendationCard(profile)}

    <form data-form="power" data-profile="${esc(profile.id)}">
      <div class="preset-grid">${presetCards}</div>
      <div class="card mt-20">
        <div class="card-head">
          <div>
            <h2>${t("Ajustes avançados")}</h2>
            <p>${t("Opcional. Campos vazios usam o valor do preset selecionado.")}</p>
          </div>
          <span class="badge">${profile.overrides && Object.keys(profile.overrides).length ? countText(Object.keys(profile.overrides).length, "ajuste", "ajustes") : t("Somente preset")}</span>
        </div>
        <div class="advanced-grid">${advancedFields}</div>
        <div class="hero-actions mt-20">
          <button class="btn primary" type="submit">${t("Salvar potência")}</button>
          <button class="btn ghost" type="button" data-action="reset-power">${t("Limpar ajustes")}</button>
        </div>
      </div>
    </form>

    ${metricsCard()}

    <div class="hint-box mt-20">
      <strong>${t("Dica:")}</strong> ${t("no modo de teste a potência não muda a resposta fixa. Ela vale para o Ollama, para a nuvem e para o jogo.")}
      ${t("Se o PC engasgar, reduza o contexto ou escolha um modelo menor antes de mexer nos outros campos.")}
    </div>`;
}

function normalizeHistoryEntry(entry) {
  const role = entry?.role === "assistant" ? "assistant" : "user";
  let content = String(entry?.content ?? "");
  if (role === "user") content = content.replace(/^Você:\s*/i, "");
  const normalized = { role, content, at: Number(entry?.at) || Date.now() };
  if (entry?.source === "test") normalized.source = "test";
  return normalized;
}

function lastChatEntry(profileId) {
  const entries = (state.chatMessages.get(profileId) ?? []).filter((entry) => entry.role !== "error");
  return entries[entries.length - 1] ?? null;
}

function canRegenerate(profileId) {
  const last = lastChatEntry(profileId);
  return Boolean(
    last
    && !state.chatPending
    && last.source === "test"
    && (last.role === "assistant" || last.role === "user")
  );
}

function lastUserMessage(profileId) {
  const entries = state.chatMessages.get(profileId) ?? [];
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    if (entries[index].role === "user") return entries[index].content;
  }
  return "";
}

function chatMessagesHtml(profile) {
  const entries = state.chatMessages.get(profile.id);
  if (!entries) {
    return `<div class="chat-empty"><div class="loading-orb"></div><p>${t("Carregando o histórico de {name}...", { name: profile.name })}</p></div>`;
  }

  if (entries.length === 0 && !state.chatPending) {
    const saved = (profile.savedPrompts ?? []).filter((item) => item.text).slice(0, 4);
    const suggestions = saved.length
      ? saved.map((item) => item.text)
      : [
        t("Oi! Como você está hoje?"),
        t("O que achou do último passeio?"),
        t("O que te deixou curiosa?")
      ];
    const packBadge = profile.appliedPack
      ? `<span class="badge accent chat-pack-badge" title="${esc(t("Pacote aplicado"))}">${esc(appliedPackLabel(profile.appliedPack))}</span>`
      : "";
    return `
      <div class="chat-empty">
        ${avatarHtml(profile)}
        ${packBadge}
        <h3>${t("Converse com {name}", { name: profile.name })}</h3>
        <p>${t("Este teste usa o mesmo modelo, potência e histórico do jogo. As mensagens ficam salvas só neste computador.")}</p>
        <div class="suggestions">
          ${suggestions.map((text) => `<button class="suggestion" data-action="suggest" data-text="${esc(text)}">${esc(text)}</button>`).join("")}
        </div>
        ${saved.length ? `<span class="chat-suggest-label">${t("Sugestões do pacote")}</span>` : ""}
      </div>`;
  }

  const visible = entries.filter((entry) => entry.role !== "error");
  const lastVisible = visible[visible.length - 1] ?? null;
  const streaming = entries.some((entry) => entry.streaming);

  const messages = entries.map((entry) => {
    if (entry.role === "error") {
      return `<div class="message system"><div class="bubble">${esc(entry.content)}</div></div>`;
    }

    const isUser = entry.role === "user";
    const commands = Array.isArray(entry.command) ? entry.command : [];
    const isLast = entry === lastVisible;
    const canRegen = !isUser && isLast && entry.source === "test" && !state.chatPending;
    const bubble = entry.streaming && !entry.content
      ? `<span class="typing" aria-label="${esc(profile.name)} ${t("está digitando")}"><i></i><i></i><i></i></span>`
      : `${esc(entry.content)}${entry.streaming ? `<span class="stream-caret" aria-hidden="true"></span>` : ""}`;
    return `
      <div class="message ${isUser ? "user" : ""}">
        ${isUser ? "" : avatarHtml(profile, true)}
        <div class="message-content">
          <div class="bubble ${entry.streaming ? "streaming" : ""}">${bubble}</div>
          <div class="message-meta">
            <span>${esc(formatTime(entry.at))}</span>
            ${commands.map((command) => `<span class="command-chip">${esc(command?.name ?? t("comando"))}</span>`).join("")}
            ${entry.stats?.totalMs ? `<span>${esc(String(entry.stats.totalMs))} ms</span>` : ""}
            ${entry.content ? `<button class="message-action" data-action="copy" data-copy="${esc(entry.content)}" title="${t("Copiar mensagem")}" aria-label="${t("Copiar mensagem")}">${icon.copy}</button>` : ""}
            ${canRegen ? `<button class="message-action" data-action="regenerate" title="${t("Regenerar resposta")}" aria-label="${t("Regenerar resposta")}">${icon.refresh}</button>` : ""}
          </div>
        </div>
      </div>`;
  }).join("");

  const typing = state.chatPending && !streaming ? `
    <div class="message">
      ${avatarHtml(profile, true)}
      <div class="message-content">
        <div class="bubble"><span class="typing" aria-label="${esc(profile.name)} ${t("está digitando")}"><i></i><i></i><i></i></span></div>
      </div>
    </div>` : "";

  return messages + typing;
}

function chatHeadActionsHtml(profile) {
  return `
    <button class="btn ghost small" data-action="open-inspector" title="${t("Ver o prompt e as ferramentas enviados ao modelo")}">${icon.info} <span class="chat-action-label">${t("Inspetor")}</span></button>
    <button class="btn ghost small" data-action="open-compare" title="${t("Comparar modelos")}">${icon.cpu} <span class="chat-action-label">${t("Comparar")}</span></button>
    ${canRegenerate(profile.id) ? `<button class="btn ghost small" data-action="regenerate" title="${t("Regenerar resposta")}">${icon.refresh} <span class="chat-action-label">${t("Regenerar")}</span></button>` : ""}`;
}

function renderChat() {
  if (!profileById(state.chatProfile)) {
    state.chatProfile = state.profiles[0]?.id ?? "jenny";
  }
  const profile = profileById(state.chatProfile);
  if (!profile) {
    return `${pageHead(t("Conversa"), t("Teste de conversa"), t("Converse com uma personagem antes de abrir o jogo."))}
      <div class="empty-state"><strong>${t("Nenhum perfil disponível")}</strong><p>${t("Entre no jogo para que o JennyAI crie as personagens.")}</p></div>`;
  }

  const preset = presetById(profile.preset);
  const mode = providerMode();
  const isCloud = mode === "openai" || mode === "gemini";
  const isOllama = mode === "ollama";
  const model = isCloud
    ? (state.status?.provider?.model || t("Não definido"))
    : modelLabel(profile);
  const count = state.chatMessages.get(profile.id)?.filter((entry) => entry.role !== "error").length ?? profile.historyCount;

  const selectOptions = state.profiles.map((item) => (
    `<option value="${esc(item.id)}" ${item.id === profile.id ? "selected" : ""}>${esc(item.name)}</option>`
  )).join("");

  return `
    <div class="chat-layout">
      <aside class="chat-side card">
        <h2>${t("Personagem")}</h2>
        <div class="field">
          <span>${t("Quem vai responder")}</span>
          <select data-change="chat-profile" aria-label="${t("Personagem da conversa")}">${selectOptions}</select>
        </div>
        <div class="chat-profile">
          ${avatarHtml(profile, true)}
          <div class="chat-profile-copy">
            <strong>${esc(profile.name)}</strong>
            <span>${esc(t(profile.tagline || "Personagem do JennyAI"))}</span>
          </div>
        </div>
        <div class="kv"><span>${t("Modelo")}</span><code title="${esc(model)}">${esc(model)}</code></div>
        <div class="kv"><span>${t("Potência")}</span><span class="badge ${presetMeta(profile.preset).tone}">${esc(t(preset?.name ?? "Equilibrado"))}</span></div>
        ${profile.appliedPack ? `<div class="kv"><span>${t("Pacote")}</span><span class="apply-meta" title="${esc(t("Pacote aplicado"))}">${esc(appliedPackLabel(profile.appliedPack))}</span></div>` : ""}
        ${profile.appliedPack?.skillCount ? `<div class="kv"><span>${t("Skills")}</span><span>${countText(profile.appliedPack.skillCount, "skill", "skills")}</span></div>` : ""}
        <div class="kv"><span>${t("Histórico")}</span><span id="chat-history-count">${countText(count, "mensagem", "mensagens")}</span></div>
        <div class="chat-side-actions">
          <button class="btn ghost small" data-action="edit-agent" data-profile="${esc(profile.id)}">${icon.sliders} ${t("Configurar agente")}</button>
          ${profile.appliedPack ? `<button class="btn subtle small" data-action="revert-pack" data-profile="${esc(profile.id)}">${icon.undo} ${t("Reverter pacote")}</button>` : ""}
          <button class="btn subtle small" data-action="clear-chat-history" data-profile="${esc(profile.id)}">${icon.trash} ${t("Limpar histórico")}</button>
        </div>
        <p class="chat-note">${isCloud ? t("As respostas vêm da nuvem e podem custar dinheiro.") : isOllama ? t("As respostas vêm do Ollama neste computador.") : t("Modo de teste: respostas fixas, sem usar um modelo.")}</p>
      </aside>

      <section class="chat-panel card">
        <header class="chat-head">
          ${avatarHtml(profile, true)}
          <div class="chat-head-copy">
            <strong>${esc(profile.name)}</strong>
            <span id="chat-head-subtitle">${countText(count, "mensagem", "mensagens")} ${t("neste computador")}</span>
          </div>
          <div class="chat-head-actions" id="chat-head-actions">${chatHeadActionsHtml(profile)}</div>
          <span class="badge ${modeTone()}">${esc(modeLabel())}</span>
        </header>
        <div class="chat-messages" id="chat-messages">${chatMessagesHtml(profile)}</div>
        <form class="chat-input" data-form="chat">
          <textarea id="chat-input" maxlength="2000" rows="1" placeholder="${t("Escreva como se estivesse no jogo...")}" aria-label="${t("Mensagem")}"></textarea>
          <button class="btn primary" type="submit" id="chat-send" ${state.chatPending ? "disabled" : ""}>${state.chatPending ? t("Enviando...") : t("Enviar")}</button>
          <button class="btn danger" type="button" id="chat-stop" data-action="stop-chat" ${state.chatPending ? "" : "hidden"}>${icon.stop} ${t("Parar")}</button>
        </form>
      </section>
    </div>`;
}

/* ----------------------------- Creator Studio ----------------------------- */

const PACK_LANGUAGE_NAMES = {
  pt_br: "Português (Brasil)",
  en: "English",
  es: "Español",
  ru: "Русский"
};

function packLanguageLabel(id) {
  if (!id || id === "multi") return t("Vários idiomas");
  return PACK_LANGUAGE_NAMES[id] ?? id;
}

function packLanguageOptions(selected = "multi") {
  const ids = state.packMeta?.languages ?? ["pt_br", "en", "es", "ru", "multi"];
  return ids.map((id) => (
    `<option value="${esc(id)}" ${id === selected ? "selected" : ""}>${esc(packLanguageLabel(id))}</option>`
  )).join("");
}

const PACK_KIND_NAMES = {
  mixed: "Misto",
  persona: "Persona",
  prompt: "Prompts",
  style: "Estilo",
  preset: "Presets"
};

function packKindLabel(id) {
  return t(PACK_KIND_NAMES[id] ?? "Misto");
}

function packKindOptions(selected = "mixed") {
  const ids = state.packMeta?.kinds ?? ["mixed", "persona", "prompt", "style", "preset"];
  return ids.map((id) => (
    `<option value="${esc(id)}" ${id === selected ? "selected" : ""}>${esc(packKindLabel(id))}</option>`
  )).join("");
}

function packKindFilterOptions(selected = "all") {
  const ids = state.packMeta?.kinds ?? ["mixed", "persona", "prompt", "style", "preset"];
  return [
    `<option value="all" ${selected === "all" ? "selected" : ""}>${t("Todos os tipos")}</option>`,
    ...ids.map((id) => (
      `<option value="${esc(id)}" ${id === selected ? "selected" : ""}>${esc(packKindLabel(id))}</option>`
    ))
  ].join("");
}

function packPresetOptions(selected = "balanced") {
  const presets = state.presets?.length ? state.presets : [
    { id: "economical", name: "Econômico" },
    { id: "balanced", name: "Equilibrado" },
    { id: "immersive", name: "Imersivo" }
  ];
  return presets.map((preset) => (
    `<option value="${esc(preset.id)}" ${preset.id === selected ? "selected" : ""}>${esc(t(preset.name))}</option>`
  )).join("");
}

function packCoverPreviewHtml(draft) {
  const media = (draft?.media ?? []).find((item) => item.id === draft?.cover);
  if (!media) return `<span class="cover-placeholder">${icon.image}</span>`;
  return `<img src="${esc(media.data)}" alt="${t("Capa do pacote")}">`;
}

function packStats() {
  if (state.packStats) return state.packStats;
  return (state.packs ?? []).reduce((total, pack) => ({
    packs: total.packs + 1,
    personas: total.personas + (pack.counts?.personas ?? 0),
    prompts: total.prompts + (pack.counts?.prompts ?? 0),
    skills: total.skills + (pack.counts?.skills ?? 0),
    presets: total.presets + (pack.counts?.presets ?? 0),
    media: total.media + (pack.counts?.media ?? 0)
  }), { packs: 0, personas: 0, prompts: 0, skills: 0, presets: 0, media: 0 });
}

function packTagsHtml(tags, limit = 4) {
  if (!tags?.length) return "";
  const visible = tags.slice(0, limit);
  const rest = tags.length - visible.length;
  return `<div class="pack-tags">${visible.map((tag) => `<span class="pack-tag">${esc(tag)}</span>`).join("")}${rest > 0 ? `<span class="pack-tag">+${rest}</span>` : ""}</div>`;
}

function packCountsHtml(counts = {}) {
  const entries = [
    [counts.personas ?? 0, "persona", "personas"],
    [counts.prompts ?? 0, "prompt", "prompts"],
    [counts.skills ?? 0, "skill", "skills"],
    [counts.presets ?? 0, "preset", "presets"]
  ].filter(([count]) => count > 0);
  if (!entries.length) return `<span class="pack-count">${t("Sem conteúdo")}</span>`;
  return entries.map(([count, one, many]) => `<span class="pack-count">${countText(count, one, many)}</span>`).join("");
}

function packCardHtml(pack) {
  const cover = pack.cover
    ? `<img class="pack-cover-img" src="${esc(pack.cover)}" alt="${t("Capa de {name}", { name: pack.name })}" loading="lazy">`
    : `<div class="pack-cover-empty" aria-hidden="true"><span class="pack-orbit"></span></div>`;
  const search = [pack.name, pack.author, pack.description, pack.kind, ...(pack.tags ?? [])]
    .join(" ")
    .toLocaleLowerCase();
  return `
    <article class="pack-card" data-pack-card data-kind="${esc(pack.kind ?? "mixed")}" data-language="${esc(pack.language ?? "multi")}" data-search="${esc(search)}">
      <div class="pack-cover">
        ${cover}
        <span class="badge pack-version">v${esc(pack.version)}</span>
      </div>
      <div class="pack-body">
        <div class="pack-title-row">
          <h3>${esc(pack.name)}</h3>
          <span class="badge pack-kind">${esc(packKindLabel(pack.kind))}</span>
        </div>
        </div>
        <p class="pack-author">${esc(t("por {author}", { author: pack.author }))} · ${esc(packLanguageLabel(pack.language))}</p>
        ${pack.description ? `<p class="pack-description">${esc(pack.description)}</p>` : ""}
        ${packTagsHtml(pack.tags)}
        <div class="pack-counts">${packCountsHtml(pack.counts)}</div>
        <div class="pack-actions">
          <button class="btn primary small" data-action="apply-pack" data-pack="${esc(pack.id)}">${icon.spark} ${t("Aplicar")}</button>
          <button class="btn subtle small" data-action="edit-pack" data-pack="${esc(pack.id)}">${icon.edit} ${t("Editar")}</button>
          <button class="btn ghost small" data-action="export-pack" data-pack="${esc(pack.id)}">${icon.download} ${t("Exportar")}</button>
          <button class="icon-btn danger-icon" data-action="delete-pack" data-pack="${esc(pack.id)}" title="${t("Excluir pacote")}" aria-label="${esc(t("Excluir {name}", { name: pack.name }))}">${icon.trash}</button>
        </div>
      </div>
    </article>`;
}

function renderCreator() {
  const packs = state.packs ?? [];
  const stats = packStats();
  const cards = packs.map(packCardHtml).join("");
  return `
    ${pageHead("Creator Studio", t("Biblioteca de conteúdo"), t("Crie, importe e exporte pacotes .orbe com personas, prompts, skills e presets."), `
      <button class="btn ghost" data-action="import-pack">${icon.upload} ${t("Importar .orbe")}</button>
      <button class="btn primary" data-action="new-pack">${icon.plus} ${t("Novo pacote")}</button>
    `)}
    <div class="stats creator-stats">
      <div class="stat">
        <span class="stat-label">${t("Pacotes")}</span>
        <div class="stat-value">${stats.packs}<small>${t("na biblioteca")}</small></div>
        <span class="stat-note">${t("Arquivos .orbe neste computador")}</span>
      </div>
      <div class="stat">
        <span class="stat-label">${t("Personas")}</span>
        <div class="stat-value">${stats.personas}<small>${plural(stats.personas, "persona", "personas")}</small></div>
        <span class="stat-note">${t("em todos os pacotes")}</span>
      </div>
      <div class="stat">
        <span class="stat-label">${t("Prompts")}</span>
        <div class="stat-value">${stats.prompts}<small>${plural(stats.prompts, "prompt", "prompts")}</small></div>
        <span class="stat-note">${t("em todos os pacotes")}</span>
      </div>
      <div class="stat">
        <span class="stat-label">${t("Skills")}</span>
        <div class="stat-value">${stats.skills}<small>${plural(stats.skills, "skill", "skills")}</small></div>
        <span class="stat-note">${t("em todos os pacotes")}</span>
      </div>
      <div class="stat">
        <span class="stat-label">${t("Presets")}</span>
        <div class="stat-value">${stats.presets}<small>${plural(stats.presets, "preset", "presets")}</small></div>
        <span class="stat-note">${t("em todos os pacotes")}</span>
      </div>
    </div>
    <div class="creator-toolbar">
      <label class="creator-search">
        <span class="sr-only">${t("Buscar pacotes")}</span>
        ${icon.search}
        <input id="creator-search" type="search" value="${esc(state.packFilter.query)}" placeholder="${t("Buscar por nome, autor ou tag")}" autocomplete="off">
      </label>
      <label class="creator-kind-filter">
        <span class="sr-only">${t("Filtrar por tipo")}</span>
        <select id="creator-kind">${packKindFilterOptions(state.packFilter.kind)}</select>
      </label>
      <span class="hint" id="creator-filter-count"></span>
    </div>
    ${packs.length
      ? `<div class="pack-grid" id="creator-pack-grid">${cards}</div>
        <div class="empty-state card creator-empty" id="creator-filter-empty" hidden>
          <div class="model-icon">${icon.search}</div>
          <strong>${t("Nenhum pacote corresponde ao filtro")}</strong>
          <p>${t("Tente outro termo ou remova o filtro de tipo.")}</p>
        </div>`
      : `<div class="empty-state card creator-empty">
          <div class="model-icon">${icon.box}</div>
          <strong>${t("Nenhum pacote ainda")}</strong>
          <p>${t("Crie um pacote do zero ou importe um arquivo .orbe para começar.")}</p>
          <div class="empty-actions">
            <button class="btn primary" data-action="new-pack">${icon.plus} ${t("Novo pacote")}</button>
            <button class="btn ghost" data-action="import-pack">${icon.upload} ${t("Importar .orbe")}</button>
          </div>
        </div>`}
    <div class="hint-box mt-20">
      <strong>${t("Formato aberto:")}</strong> ${t("O pacote é conteúdo declarativo: personas, prompts, skills, presets e imagens. Nada é executado.")}
      ${t("Limites: 30 personas, 50 prompts, 20 skills, 20 presets e 3 MB de imagens por pacote.")}
    </div>
    <input type="file" id="pack-import-input" accept=".orbe,application/json" hidden>`;
}

function applyPackFilter() {
  const query = String(state.packFilter.query ?? "").trim().toLocaleLowerCase();
  const kind = state.packFilter.kind ?? "all";
  const cards = [...document.querySelectorAll("[data-pack-card]")];
  let visible = 0;
  for (const card of cards) {
    const matchesQuery = !query || String(card.dataset.search ?? "").includes(query);
    const matchesKind = kind === "all" || card.dataset.kind === kind;
    const show = matchesQuery && matchesKind;
    card.hidden = !show;
    if (show) visible += 1;
  }
  const empty = $("#creator-filter-empty");
  if (empty) empty.hidden = visible > 0 || cards.length === 0;
  const count = $("#creator-filter-count");
  if (count) {
    count.textContent = cards.length
      ? `${new Intl.NumberFormat(locale()).format(visible)} ${t("de")} ${countText(cards.length, "pacote", "pacotes")}`
      : "";
  }
}

function newPackDraft() {
  const uiLanguage = state.settings?.language;
  return {
    format: "orbe-pack",
    schemaVersion: 2,
    id: "",
    name: "",
    version: "1.0.0",
    author: "",
    description: "",
    license: "",
    language: ["pt_br", "en", "es", "ru"].includes(uiLanguage) ? uiLanguage : "multi",
    kind: "mixed",
    tags: [],
    personas: [{ name: "", tagline: "", description: "", systemPrompt: "", greeting: "" }],
    prompts: [],
    skills: [],
    presets: [],
    media: [],
    cover: ""
  };
}

function packPersonaItemHtml(persona = {}) {
  return `
    <div class="pack-item" data-pack-item="persona">
      <div class="pack-item-head">
        <strong>${t("Persona")}</strong>
        <button type="button" class="icon-btn" data-action="remove-pack-item" title="${t("Remover")}" aria-label="${t("Remover persona")}">${icon.trash}</button>
      </div>
      <div class="field-row">
        <label class="field"><span>${t("Nome")}</span><input data-field="name" maxlength="60" value="${esc(persona.name)}" placeholder="Luna"></label>
        <label class="field"><span>${t("Frase curta")}</span><input data-field="tagline" maxlength="120" value="${esc(persona.tagline)}" placeholder="${t("Curiosa e afetuosa.")}"></label>
      </div>
      <label class="field"><span>${t("Instruções (system prompt)")}</span><textarea data-field="systemPrompt" maxlength="8000" placeholder="${t("Você é {name}, uma companheira curiosa...", { name: persona.name || "Luna" })}">${esc(persona.systemPrompt)}</textarea></label>
      <div class="field-row">
        <label class="field"><span>${t("Saudação")}</span><input data-field="greeting" maxlength="500" value="${esc(persona.greeting)}" placeholder="${t("Oi! O que vamos fazer hoje?")}"></label>
        <label class="field"><span>${t("Descrição")}</span><input data-field="description" maxlength="2000" value="${esc(persona.description)}"></label>
      </div>
    </div>`;
}

function packPromptItemHtml(prompt = {}) {
  return `
    <div class="pack-item" data-pack-item="prompt">
      <div class="pack-item-head">
        <strong>${t("Prompt")}</strong>
        <button type="button" class="icon-btn" data-action="remove-pack-item" title="${t("Remover")}" aria-label="${t("Remover prompt")}">${icon.trash}</button>
      </div>
      <div class="field-row">
        <label class="field"><span>${t("Título")}</span><input data-field="title" maxlength="80" value="${esc(prompt.title)}"></label>
        <label class="field"><span>${t("Idioma")}</span><select data-field="language">${packLanguageOptions(prompt.language ?? "multi")}</select></label>
      </div>
      <label class="field"><span>${t("Texto")}</span><textarea data-field="text" maxlength="8000">${esc(prompt.text)}</textarea></label>
      <label class="field"><span>${t("Tags")}</span><input data-field="tags" value="${esc((prompt.tags ?? []).join(", "))}" placeholder="${t("separe por vírgulas")}"></label>
    </div>`;
}

function packSkillItemHtml(skill = {}) {
  return `
    <div class="pack-item" data-pack-item="skill">
      <div class="pack-item-head">
        <strong>${t("Skill")}</strong>
        <button type="button" class="icon-btn" data-action="remove-pack-item" title="${t("Remover")}" aria-label="${t("Remover skill")}">${icon.trash}</button>
      </div>
      <div class="field-row">
        <label class="field"><span>${t("Nome")}</span><input data-field="name" maxlength="60" value="${esc(skill.name)}" placeholder="${t("Diálogo enxuto")}"></label>
        <label class="field"><span>${t("Idioma")}</span><select data-field="language">${packLanguageOptions(skill.language ?? "multi")}</select></label>
      </div>
      <label class="field"><span>${t("Descrição")}</span><input data-field="description" maxlength="500" value="${esc(skill.description)}" placeholder="${t("Uma frase sobre o que esta skill orienta.")}"></label>
      <label class="field"><span>${t("Instrução")}</span><textarea data-field="instruction" maxlength="4000" placeholder="${t("Oriente tom, estilo ou lore. As regras do jogo continuam acima.")}">${esc(skill.instruction)}</textarea></label>
      <label class="field"><span>${t("Tags")}</span><input data-field="tags" value="${esc((skill.tags ?? []).join(", "))}" placeholder="${t("separe por vírgulas")}"></label>
    </div>`;
}

function packPresetItemHtml(preset = {}) {
  const overrides = preset.overrides ?? {};
  return `
    <div class="pack-item" data-pack-item="preset">
      <div class="pack-item-head">
        <strong>${t("Preset")}</strong>
        <button type="button" class="icon-btn" data-action="remove-pack-item" title="${t("Remover")}" aria-label="${t("Remover preset")}">${icon.trash}</button>
      </div>
      <div class="field-row">
        <label class="field"><span>${t("Nome")}</span><input data-field="name" maxlength="60" value="${esc(preset.name)}" placeholder="${t("Longa")}"></label>
        <label class="field"><span>${t("Preset base")}</span><select data-field="base">${packPresetOptions(preset.base ?? "balanced")}</select></label>
      </div>
      <div class="field-row-3">
        <label class="field"><span>${t("Criatividade")}</span><input type="number" step="0.01" min="0" max="2" data-field="temperature" value="${overrides.temperature ?? ""}" placeholder="0.65"></label>
        <label class="field"><span>${t("Contexto")}</span><input type="number" step="1" min="512" max="32768" data-field="numCtx" value="${overrides.numCtx ?? ""}" placeholder="4096"></label>
        <label class="field"><span>${t("Resposta máxima")}</span><input type="number" step="1" min="16" max="2048" data-field="numPredict" value="${overrides.numPredict ?? ""}" placeholder="120"></label>
      </div>
    </div>`;
}

function packEditorBody(draft, editing) {
  const personas = draft.personas ?? [];
  const prompts = draft.prompts ?? [];
  const skills = draft.skills ?? [];
  const presets = draft.presets ?? [];
  return `
    <form id="pack-form" data-form="pack" data-editing="${editing ? "1" : "0"}" class="stack pack-editor">
      <div class="pack-cover-field">
        <div class="pack-cover-preview" id="pack-cover-preview">${packCoverPreviewHtml(draft)}</div>
        <div class="pack-cover-copy">
          <span class="field-label">${t("Capa")}</span>
          <p class="hint">${t("PNG, JPEG, WEBP ou GIF, até 256 KB.")}</p>
          <div class="pack-cover-actions">
            <button type="button" class="btn ghost small" data-action="pick-pack-cover">${icon.image} ${t("Escolher imagem")}</button>
            <button type="button" class="btn ghost small" data-action="remove-pack-cover" ${draft.cover ? "" : "hidden"}>${t("Remover capa")}</button>
          </div>
          <input type="file" id="pack-cover-input" data-change="pack-cover" accept="image/png,image/jpeg,image/webp,image/gif" hidden>
        </div>
      </div>

      <div class="field-row">
        <label class="field"><span>${t("Nome")}</span><input name="name" maxlength="80" required value="${esc(draft.name)}" placeholder="Luna"></label>
        <label class="field"><span>${t("Identificador")}</span><input name="id" maxlength="80" value="${esc(draft.id)}" ${editing ? "disabled" : ""} placeholder="luna"><small class="hint">${editing ? t("O identificador não muda depois de salvar.") : t("Gerado a partir do nome se ficar em branco.")}</small></label>
      </div>
      <div class="field-row-3">
        <label class="field"><span>${t("Versão")}</span><input name="version" maxlength="24" value="${esc(draft.version)}" placeholder="1.0.0"></label>
        <label class="field"><span>${t("Autor")}</span><input name="author" maxlength="80" value="${esc(draft.author)}" placeholder="DuckGuy594"></label>
        <label class="field"><span>${t("Licença")}</span><input name="license" maxlength="80" value="${esc(draft.license)}" placeholder="CC-BY-4.0"></label>
      </div>
      <div class="field-row-3">
        <label class="field"><span>${t("Idioma")}</span><select name="language">${packLanguageOptions(draft.language)}</select></label>
        <label class="field"><span>${t("Tipo de pacote")}</span><select name="kind">${packKindOptions(draft.kind ?? "mixed")}</select></label>
        <label class="field"><span>${t("Tags")}</span><input name="tags" value="${esc((draft.tags ?? []).join(", "))}" placeholder="${t("separe por vírgulas")}"></label>
      </div>
      <label class="field"><span>${t("Descrição")}</span><textarea name="description" maxlength="2000">${esc(draft.description)}</textarea></label>

      <section class="pack-section">
        <div class="pack-section-head">
          <div><h3>${t("Personas")}</h3><p>${t("Personagens e instruções de comportamento.")}</p></div>
          <button type="button" class="btn subtle small" data-action="add-pack-persona">${icon.plus} ${t("Adicionar persona")}</button>
        </div>
        <div class="pack-items" id="pack-personas">${personas.length ? personas.map(packPersonaItemHtml).join("") : `<p class="pack-empty">${t("Nenhuma persona ainda.")}</p>`}</div>
      </section>

      <section class="pack-section">
        <div class="pack-section-head">
          <div><h3>${t("Prompts")}</h3><p>${t("Prompts reutilizáveis para testar conversas.")}</p></div>
          <button type="button" class="btn subtle small" data-action="add-pack-prompt">${icon.plus} ${t("Adicionar prompt")}</button>
        </div>
        <div class="pack-items" id="pack-prompts">${prompts.length ? prompts.map(packPromptItemHtml).join("") : `<p class="pack-empty">${t("Nenhum prompt ainda.")}</p>`}</div>
      </section>

      <section class="pack-section">
        <div class="pack-section-head">
          <div><h3>${t("Skills de conteúdo")}</h3><p>${t("Orientações declarativas de tom, estilo ou lore. Nada é executado.")}</p></div>
          <button type="button" class="btn subtle small" data-action="add-pack-skill">${icon.plus} ${t("Adicionar skill")}</button>
        </div>
        <div class="pack-items" id="pack-skills">${skills.length ? skills.map(packSkillItemHtml).join("") : `<p class="pack-empty">${t("Nenhuma skill ainda.")}</p>`}</div>
      </section>

      <section class="pack-section">
        <div class="pack-section-head">
          <div><h3>${t("Presets")}</h3><p>${t("Ajustes de geração para o Ollama.")}</p></div>
          <button type="button" class="btn subtle small" data-action="add-pack-preset">${icon.plus} ${t("Adicionar preset")}</button>
        </div>
        <div class="pack-items" id="pack-presets">${presets.length ? presets.map(packPresetItemHtml).join("") : `<p class="pack-empty">${t("Nenhum preset ainda.")}</p>`}</div>
      </section>
    </form>`;
}

async function openPackEditor(packId = "") {
  let draft = newPackDraft();
  let editing = false;
  if (packId) {
    const data = await api(`/api/packs/${encodeURIComponent(packId)}`);
    draft = JSON.parse(JSON.stringify(data.pack));
    editing = true;
  }
  state.packDraft = draft;
  openModal({
    title: editing ? t("Editar {name}", { name: draft.name }) : t("Novo pacote .orbe"),
    subtitle: t("Conteúdo declarativo, sem código executável."),
    iconHtml: icon.box,
    wide: true,
    body: packEditorBody(draft, editing),
    footer: `
      <button class="btn ghost" data-action="close-modal">${t("Cancelar")}</button>
      <button class="btn primary" type="submit" form="pack-form">${icon.check} ${t("Salvar pacote")}</button>`
  });
}

function splitTags(value) {
  return String(value ?? "")
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function collectPackItems(form, kind) {
  return [...form.querySelectorAll(`[data-pack-item="${kind}"]`)].map((item) => {
    const read = (field) => item.querySelector(`[data-field="${field}"]`)?.value.trim() ?? "";
    if (kind === "persona") {
      return {
        name: read("name"),
        tagline: read("tagline"),
        description: read("description"),
        systemPrompt: read("systemPrompt"),
        greeting: read("greeting")
      };
    }
    if (kind === "prompt") {
      return {
        title: read("title"),
        text: read("text"),
        tags: splitTags(read("tags")),
        language: read("language") || "multi"
      };
    }
    if (kind === "skill") {
      return {
        name: read("name"),
        description: read("description"),
        instruction: read("instruction"),
        tags: splitTags(read("tags")),
        language: read("language") || "multi"
      };
    }
    const overrides = {};
    for (const key of ["temperature", "numCtx", "numPredict"]) {
      const raw = read(key);
      if (raw !== "") overrides[key] = Number(raw);
    }
    return { name: read("name"), base: read("base") || "balanced", overrides };
  });
}

function showPackFormError(error) {
  const body = $("#modal-body");
  const message = error.message || t("Não consegui salvar.");
  if (!body) {
    toast(message, true);
    return;
  }
  const details = Array.isArray(error.errors) ? error.errors : [];
  let box = body.querySelector(".form-error");
  if (!box) {
    box = document.createElement("div");
    box.className = "form-error";
    body.prepend(box);
  }
  box.innerHTML = `<strong>${esc(message)}</strong>${details.length ? `<ul>${details.map((detail) => `<li>${esc(detail.path ? `${detail.path}: ` : "")}${esc(detail.message)}</li>`).join("")}</ul>` : ""}`;
  box.scrollIntoView({ block: "nearest" });
}

async function savePack(form) {
  const data = new FormData(form);
  const editing = form.dataset.editing === "1";
  const draft = state.packDraft ?? newPackDraft();
  const pack = {
    format: "orbe-pack",
    schemaVersion: 2,
    id: editing ? draft.id : (String(data.get("id") ?? "").trim() || undefined),
    name: String(data.get("name") ?? "").trim(),
    version: String(data.get("version") ?? "").trim(),
    author: String(data.get("author") ?? "").trim(),
    description: String(data.get("description") ?? "").trim(),
    license: String(data.get("license") ?? "").trim(),
    language: String(data.get("language") ?? "multi"),
    kind: String(data.get("kind") ?? "mixed"),
    tags: splitTags(data.get("tags")),
    createdAt: draft.createdAt,
    media: draft.media ?? [],
    cover: draft.cover ?? "",
    personas: collectPackItems(form, "persona").filter((persona) => persona.name || persona.systemPrompt),
    prompts: collectPackItems(form, "prompt").filter((prompt) => prompt.title || prompt.text),
    skills: collectPackItems(form, "skill").filter((skill) => skill.name || skill.instruction),
    presets: collectPackItems(form, "preset").filter((preset) => preset.name || Object.keys(preset.overrides).length > 0)
  };

  try {
    await api(editing ? `/api/packs/${encodeURIComponent(draft.id)}` : "/api/packs", {
      method: editing ? "PUT" : "POST",
      body: pack
    });
  } catch (error) {
    showPackFormError(error);
    return;
  }

  state.packDraft = null;
  await reloadPacks();
  closeModal();
  toast(t("Pacote salvo."));
}

async function reloadPacks() {
  const data = await api("/api/packs");
  state.packs = data.packs ?? [];
  state.packStats = data.stats ?? null;
  state.packMeta = {
    format: data.format ?? state.packMeta?.format ?? "orbe-pack",
    schemaVersion: data.schemaVersion ?? state.packMeta?.schemaVersion ?? 2,
    languages: data.languages ?? state.packMeta?.languages ?? ["pt_br", "en", "es", "ru", "multi"],
    kinds: data.kinds ?? state.packMeta?.kinds ?? ["mixed", "persona", "prompt", "style", "preset"],
    mediaTypes: data.mediaTypes ?? state.packMeta?.mediaTypes ?? ["image/png", "image/jpeg", "image/webp", "image/gif"]
  };
  render();
}

async function exportPack(packId) {
  const response = await fetch(`/api/packs/${encodeURIComponent(packId)}/export`, { headers: UI_HEADER });
  if (!response.ok) {
    let message = `Erro HTTP ${response.status}`;
    try {
      message = (await response.json()).message || message;
    } catch {
      // mantém a mensagem padrão
    }
    throw new Error(message);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${packId}.orbe`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(t("Pacote exportado."));
}

function deletePack(packId) {
  const pack = state.packs.find((item) => item.id === packId);
  if (!pack) return;
  openConfirm({
    title: t("Excluir pacote"),
    message: t('O pacote "{name}" será removido deste computador. O arquivo .orbe pode ser importado de novo.', { name: pack.name }),
    confirmLabel: t("Excluir pacote"),
    onConfirm: async () => {
      await api(`/api/packs/${encodeURIComponent(packId)}`, { method: "DELETE" });
      await reloadPacks();
      toast(t("Pacote excluído."));
    }
  });
}

/* --------------------------- Aplicar pacotes --------------------------- */

function promptExcerpt(text, max = 220) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max).trimEnd()}…`;
}

function packPresetSummary(preset) {
  const base = presetById(preset.base);
  const baseName = t(base?.name ?? "Equilibrado");
  const overrides = Object.entries(preset.overrides ?? {})
    .map(([key, value]) => {
      const field = OVERRIDE_FIELDS.find((item) => item.key === key);
      return `${t(field?.label ?? key)} ${value}`;
    })
    .join(" · ");
  return overrides ? `${baseName} · ${overrides}` : baseName;
}

function applySelectionFromForm(form) {
  return {
    profileId: form.querySelector('[name="profileId"]')?.value ?? "",
    personaId: form.querySelector('input[name="persona"]:checked')?.value ?? "",
    presetId: form.querySelector('input[name="packPreset"]:checked')?.value ?? "",
    promptIds: [...form.querySelectorAll('input[name="prompts"]:checked')].map((input) => input.value),
    skillIds: [...form.querySelectorAll('input[name="skills"]:checked')].map((input) => input.value)
  };
}

function applyPackBody(pack, selection) {
  const profile = profileById(selection.profileId);
  const personas = pack.personas ?? [];
  const presets = pack.presets ?? [];
  const prompts = pack.prompts ?? [];
  const skills = pack.skills ?? [];

  const profileOptions = state.profiles.map((item) => (
    `<option value="${esc(item.id)}" ${item.id === selection.profileId ? "selected" : ""}>${esc(item.name)}${item.appliedPack ? ` · ${esc(item.appliedPack.packName)}` : ""}</option>`
  )).join("");

  const replacement = profile?.appliedPack
    ? `<div class="hint-box warn">
        <strong>${t("Este perfil já tem um pacote aplicado.")}</strong>
        ${t("Aplicar outro pacote substitui {name}. Reverter volta ao estado anterior ao primeiro pacote.", { name: profile.appliedPack.packName })}
      </div>`
    : "";

  const personaSection = personas.length
    ? `<section class="apply-section">
        <div class="apply-section-head">
          <div><h3>${t("Persona do pacote")}</h3><p>${t("A identidade da personagem vem do prompt abaixo.")}</p></div>
        </div>
        <div class="apply-options">
          <label class="preset-option">
            <input type="radio" name="persona" value="" ${selection.personaId ? "" : "checked"}>
            <span class="preset-option-head"><strong>${t("Manter a persona atual")}</strong></span>
            <span>${t("O prompt da personagem não muda.")}</span>
          </label>
          ${personas.map((persona) => `
            <label class="preset-option">
              <input type="radio" name="persona" value="${esc(persona.id)}" ${persona.id === selection.personaId ? "checked" : ""}>
              <span class="preset-option-head"><strong>${esc(persona.name)}</strong></span>
              ${persona.tagline ? `<span>${esc(persona.tagline)}</span>` : ""}
              ${persona.systemPrompt ? `<span class="apply-excerpt">${esc(promptExcerpt(persona.systemPrompt))}</span>` : ""}
            </label>`).join("")}
        </div>
      </section>`
    : "";

  const presetSection = presets.length
    ? `<section class="apply-section">
        <div class="apply-section-head">
          <div><h3>${t("Potência do pacote")}</h3><p>${t("Contexto, criatividade e velocidade de geração.")}</p></div>
        </div>
        <div class="apply-options">
          <label class="preset-option">
            <input type="radio" name="packPreset" value="" ${selection.presetId ? "" : "checked"}>
            <span class="preset-option-head"><strong>${t("Manter a potência atual")}</strong></span>
            <span>${t("Modelo, contexto e velocidade não mudam.")}</span>
          </label>
          ${presets.map((preset) => `
            <label class="preset-option">
              <input type="radio" name="packPreset" value="${esc(preset.id)}" ${preset.id === selection.presetId ? "checked" : ""}>
              <span class="preset-option-head"><strong>${esc(preset.name)}</strong></span>
              <span>${esc(packPresetSummary(preset))}</span>
            </label>`).join("")}
        </div>
      </section>`
    : "";

  const skillSection = skills.length
    ? `<section class="apply-section">
        <div class="apply-section-head">
          <div><h3>${t("Skills de conteúdo")}</h3><p>${t("Tom, estilo ou lore escolhidos para complementar o prompt da personagem.")}</p></div>
        </div>
        <div class="apply-prompts">
          ${skills.map((skill, index) => `
            <label class="apply-prompt">
              <input type="checkbox" name="skills" value="${esc(skill.id)}" ${selection.skillIds.includes(skill.id) ? "checked" : ""}>
              <span class="apply-prompt-copy">
                <strong>${esc(skill.name || t("Skill {number}", { number: index + 1 }))}</strong>
                <span>${esc(promptExcerpt(skill.instruction, 260))}</span>
              </span>
            </label>`).join("")}
        </div>
        <div class="hint-box">
          ${t("As skills entram como orientação declarativa no prompt. Elas não substituem regras do jogo, ferramentas, consentimento, relações ou cenas.")}
        </div>
      </section>`
    : "";

  const promptSection = prompts.length
    ? `<section class="apply-section">
        <div class="apply-section-head">
          <div><h3>${t("Sugestões de conversa")}</h3><p>${t("Escolha os prompts que aparecem na aba Conversa.")}</p></div>
        </div>
        <div class="apply-prompts">
          ${prompts.map((prompt, index) => `
            <label class="apply-prompt">
              <input type="checkbox" name="prompts" value="${esc(prompt.id)}" ${selection.promptIds.includes(prompt.id) ? "checked" : ""}>
              <span class="apply-prompt-copy">
                <strong>${esc(prompt.title || t("Prompt {number}", { number: index + 1 }))}</strong>
                <span>${esc(promptExcerpt(prompt.text, 260))}</span>
              </span>
            </label>`).join("")}
        </div>
      </section>`
    : "";

  return `
    <form id="apply-pack-form" data-form="apply-pack" data-pack="${esc(pack.id)}" class="stack">
      <div class="hint-box">
        <strong>${t("Nada do jogo muda:")}</strong>
        ${t("nome, histórico, relações, cenas e animações continuam iguais. A persona substitui apenas a identidade da personagem; as regras de ferramentas e do jogo continuam ativas.")}
      </div>
      <label class="field">
        <span>${t("Perfil")}</span>
        <select name="profileId" data-change="apply-profile">${profileOptions}</select>
        <small class="hint">${t("O pacote fica salvo neste perfil e pode ser revertido depois.")}</small>
      </label>
      ${replacement}
      ${personaSection}
      ${presetSection}
      ${skillSection}
      ${promptSection}
    </form>`;
}

async function openApplyPackModal(packId, selection = null) {
  if (!state.profiles.length) {
    toast(t("Entre no jogo para que o JennyAI crie as personagens."), true);
    return;
  }

  let pack = selection?.pack ?? null;
  if (!pack) {
    try {
      const data = await api(`/api/packs/${encodeURIComponent(packId)}`);
      pack = data.pack;
    } catch (error) {
      toast(error.message, true);
      return;
    }
  }

  const personas = pack.personas ?? [];
  const presets = pack.presets ?? [];
  const prompts = pack.prompts ?? [];
  const skills = pack.skills ?? [];
  if (!personas.length && !presets.length && !prompts.length && !skills.length) {
    toast(t("Este pacote não tem conteúdo para aplicar."), true);
    return;
  }

  const profileId = state.profiles.some((item) => item.id === selection?.profileId)
    ? selection.profileId
    : (profileById(state.chatProfile)?.id ?? state.profiles[0].id);

  const chosen = {
    profileId,
    personaId: selection?.personaId ?? personas[0]?.id ?? "",
    presetId: selection?.presetId ?? presets[0]?.id ?? "",
    promptIds: selection?.promptIds ?? prompts.map((prompt) => prompt.id),
    skillIds: selection?.skillIds ?? skills.map((skill) => skill.id)
  };
  state.applyPack = { pack, ...chosen };

  openModal({
    title: t("Aplicar {name}", { name: pack.name }),
    subtitle: t("Persona, potência, skills e sugestões de conversa."),
    iconHtml: icon.spark,
    wide: true,
    body: applyPackBody(pack, chosen),
    footer: `
      <button class="btn ghost" data-action="close-modal">${t("Cancelar")}</button>
      <button class="btn primary" type="submit" form="apply-pack-form">${icon.check} ${t("Aplicar ao perfil")}</button>`
  });
}

async function submitApplyPack(form) {
  const selection = applySelectionFromForm(form);
  if (!selection.personaId && !selection.presetId && selection.promptIds.length === 0 && selection.skillIds.length === 0) {
    toast(t("Escolha pelo menos uma persona, potência, prompt ou skill."), true);
    return;
  }

  const body = { profileId: selection.profileId };
  if (selection.personaId) body.personaId = selection.personaId;
  if (selection.presetId) body.presetId = selection.presetId;
  // Se o pacote não tem prompts, não mexe nas sugestões anteriores.
  if ((state.applyPack?.pack.prompts ?? []).length) body.promptIds = selection.promptIds;
  if ((state.applyPack?.pack.skills ?? []).length) body.skillIds = selection.skillIds;

  const result = await api(`/api/packs/${encodeURIComponent(form.dataset.pack)}/apply`, {
    method: "POST",
    body
  });
  updateProfileInState(result.profile);
  state.applyPack = null;
  closeModal();
  render();
  toast(t("Pacote aplicado a {name}.", { name: result.profile.name }));
}

function revertPack(profileId) {
  const profile = profileById(profileId);
  const applied = profile?.appliedPack;
  if (!profile || !applied) return;
  openConfirm({
    title: t("Reverter pacote"),
    subtitle: t("O perfil volta ao estado anterior ao pacote."),
    message: t('O pacote "{pack}" será removido de {name}. O prompt, a potência e as sugestões voltam ao que eram antes. Histórico, nome e regras do jogo não mudam.', { pack: applied.packName, name: profile.name }),
    confirmLabel: t("Reverter"),
    iconHtml: icon.undo,
    onConfirm: async () => {
      const result = await api(`/api/profiles/${encodeURIComponent(profileId)}/revert-pack`, { method: "POST" });
      updateProfileInState(result.profile);
      render();
      toast(t("Pacote revertido."));
    }
  });
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error(t("Não consegui ler a imagem.")));
    reader.readAsDataURL(file);
  });
}

function updatePackCoverPreview() {
  const preview = $("#pack-cover-preview");
  const remove = $('[data-action="remove-pack-cover"]');
  if (preview) preview.innerHTML = packCoverPreviewHtml(state.packDraft);
  if (remove) remove.hidden = !state.packDraft?.cover;
}

async function handlePackCover(input) {
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  const allowed = state.packMeta?.mediaTypes ?? ["image/png", "image/jpeg", "image/webp", "image/gif"];
  if (!allowed.includes(file.type)) {
    toast(t("Use PNG, JPEG, WEBP ou GIF."), true);
    return;
  }
  if (file.size > 256 * 1024) {
    toast(t("A capa precisa ter no máximo 256 KB."), true);
    return;
  }
  const data = await readFileAsDataUrl(file);
  const draft = state.packDraft;
  if (!draft) return;
  draft.media = [
    { id: "cover", name: file.name || "cover", type: file.type, data },
    ...(draft.media ?? []).filter((item) => item.id !== "cover")
  ];
  draft.cover = "cover";
  updatePackCoverPreview();
}

function addPackItem(kind) {
  const containers = {
    persona: "#pack-personas",
    prompt: "#pack-prompts",
    skill: "#pack-skills",
    preset: "#pack-presets"
  };
  const renderers = {
    persona: packPersonaItemHtml,
    prompt: packPromptItemHtml,
    skill: packSkillItemHtml,
    preset: packPresetItemHtml
  };
  const container = $(containers[kind]);
  const render = renderers[kind];
  if (!container || !render) return;
  container.querySelector(".pack-empty")?.remove();
  container.insertAdjacentHTML("beforeend", render());
  container.lastElementChild?.scrollIntoView({ block: "nearest" });
}

async function handlePackFile(file) {
  if (!file) return;
  let parsed;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    toast(t("O arquivo não é um JSON válido."), true);
    return;
  }

  let result;
  try {
    result = await api("/api/packs/validate", {
      method: "POST",
      body: { pack: parsed, requireFormat: true }
    });
  } catch (error) {
    toast(error.message, true);
    return;
  }

  state.packImport = { pack: parsed, replace: Boolean(result.exists) };
  openPackImportModal(result, file.name);
}

function openPackImportModal(result, filename) {
  const pack = result.pack ?? {};
  const coverMedia = (pack.media ?? []).find((item) => item.id === pack.cover);
  const cover = coverMedia
    ? `<img src="${esc(coverMedia.data)}" alt="${t("Capa do pacote")}">`
    : `<span class="cover-placeholder">${icon.box}</span>`;
  const errors = result.errors ?? [];
  const warnings = result.warnings ?? [];
  openModal({
    title: t("Importar pacote .orbe"),
    subtitle: filename,
    iconHtml: icon.upload,
    body: `
      <div class="import-preview">
        <div class="pack-cover-preview">${cover}</div>
        <div class="import-copy">
          <h3>${esc(pack.name || t("Sem nome"))}</h3>
          <p>${esc(t("por {author}", { author: pack.author || t("Anônimo") }))} · v${esc(pack.version || "1.0.0")}</p>
          <div class="pack-counts">${packCountsHtml({
            personas: pack.personas?.length ?? 0,
            prompts: pack.prompts?.length ?? 0,
            presets: pack.presets?.length ?? 0
          })}</div>
          ${packTagsHtml(pack.tags, 6)}
        </div>
      </div>
      ${errors.length
        ? `<div class="form-error"><strong>${t("Corrija os erros antes de importar.")}</strong><ul>${errors.map((error) => `<li>${esc(error.path ? `${error.path}: ` : "")}${esc(error.message)}</li>`).join("")}</ul></div>`
        : `<p class="import-ok">${icon.check} ${t("O pacote está pronto para importar.")}</p>`}
      ${warnings.length ? `<div class="hint-box"><strong>${t("Avisos")}</strong><ul>${warnings.map((warning) => `<li>${esc(warning)}</li>`).join("")}</ul></div>` : ""}
      ${result.exists ? `<div class="hint-box warn">${t("Já existe um pacote com este id. A importação substitui o pacote atual.")}</div>` : ""}`,
    footer: errors.length
      ? `<button class="btn ghost" data-action="close-modal">${t("Fechar")}</button>`
      : `<button class="btn ghost" data-action="close-modal">${t("Cancelar")}</button>
         <button class="btn primary" data-action="confirm-pack-import">${result.exists ? t("Substituir pacote") : t("Importar pacote")}</button>`
  });
}

async function importPack() {
  const pending = state.packImport;
  if (!pending) return;
  await api("/api/packs/import", {
    method: "POST",
    body: { pack: pending.pack, replace: pending.replace }
  });
  state.packImport = null;
  await reloadPacks();
  closeModal();
  toast(t("Pacote importado."));
}

/* ------------------------------- Orbe Tools ------------------------------- */

function versionParts(value) {
  return String(value ?? "")
    .split(/[.+-]/)
    .slice(0, 3)
    .map((part) => {
      const number = Number.parseInt(part, 10);
      return Number.isFinite(number) ? number : 0;
    });
}

function compareVersions(left, right) {
  const a = versionParts(left);
  const b = versionParts(right);
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] < b[index] ? -1 : 1;
  }
  return 0;
}

function toolWithLocalState(entry) {
  const local = (state.packs ?? []).find((pack) => pack.id === entry.id);
  if (!local) {
    return { ...entry, installed: false, installedVersion: "", updateAvailable: false, installedNewer: false };
  }
  const comparison = compareVersions(entry.version, local.version);
  return {
    ...entry,
    installed: true,
    installedVersion: local.version,
    updateAvailable: comparison > 0,
    installedNewer: comparison < 0
  };
}

function toolStatus(entry) {
  if (!entry.installed) return { label: t("Grátis"), tone: "success" };
  if (entry.updateAvailable) return { label: t("Atualização"), tone: "accent" };
  if (entry.installedNewer) return { label: t("Local mais novo"), tone: "warn" };
  return { label: t("Instalado"), tone: "success" };
}

function toolCoverHtml(entry, className = "pack-cover-img") {
  return entry.cover
    ? `<img class="${className}" src="${esc(entry.cover)}" alt="${esc(t("Capa de {name}", { name: entry.name }))}" loading="lazy">`
    : `<div class="pack-cover-empty" aria-hidden="true"><span class="pack-orbit"></span></div>`;
}

function toolActionHtml(entry, small = true) {
  const suffix = small ? " small" : "";
  if (entry.updateAvailable) {
    return `<button class="btn primary${suffix}" data-action="install-tool" data-tool="${esc(entry.id)}">${icon.download} ${t("Atualizar")}</button>`;
  }
  if (entry.installed) {
    return `<button class="btn ghost${suffix}" data-action="install-tool" data-tool="${esc(entry.id)}">${icon.refresh} ${t("Reinstalar")}</button>`;
  }
  return `<button class="btn primary${suffix}" data-action="install-tool" data-tool="${esc(entry.id)}">${icon.download} ${t("Instalar")}</button>`;
}

function toolCardHtml(entry) {
  const status = toolStatus(entry);
  return `
    <article class="pack-card tool-card">
      <div class="pack-cover">
        ${toolCoverHtml(entry)}
        <span class="badge ${status.tone} tool-status">${esc(status.label)}</span>
        <span class="badge pack-version">v${esc(entry.version)}</span>
      </div>
      <div class="pack-body">
        <div class="pack-title-row">
          <h3>${esc(entry.name)}</h3>
          <span class="badge pack-kind">${esc(packKindLabel(entry.kind))}</span>
          ${entry.featured ? `<span class="badge accent tool-featured">${t("Destaque")}</span>` : ""}
        </div>
        <p class="pack-author">${esc(t("por {author}", { author: entry.author }))} · ${esc(packLanguageLabel(entry.language))}</p>
        ${entry.description ? `<p class="pack-description">${esc(entry.description)}</p>` : ""}
        ${packTagsHtml(entry.tags)}
        <div class="pack-counts">${packCountsHtml(entry.counts)}</div>
        <div class="pack-actions">
          <button class="btn ghost small" data-action="tool-details" data-tool="${esc(entry.id)}">${icon.info} ${t("Detalhes")}</button>
          ${toolActionHtml(entry)}
        </div>
      </div>
    </article>`;
}

function renderTools() {
  const packs = (state.tools ?? []).map(toolWithLocalState);
  const stats = packs.reduce((total, pack) => ({
    available: total.available + 1,
    installed: total.installed + (pack.installed ? 1 : 0),
    updates: total.updates + (pack.updateAvailable ? 1 : 0),
    personas: total.personas + (pack.counts?.personas ?? 0),
    prompts: total.prompts + (pack.counts?.prompts ?? 0),
    skills: total.skills + (pack.counts?.skills ?? 0),
    presets: total.presets + (pack.counts?.presets ?? 0)
  }), { available: 0, installed: 0, updates: 0, personas: 0, prompts: 0, skills: 0, presets: 0 });
  const totalContent = stats.personas + stats.prompts + stats.skills + stats.presets;
  return `
    ${pageHead("Orbe Tools", t("Conteúdo da comunidade"), t("Pacotes gratuitos e curados para o seu estúdio. Sem conta, sem checkout."), `
      <button class="btn ghost" data-action="download-catalog">${icon.download} ${t("Baixar catálogo")}</button>
      <button class="btn ghost" data-action="navigate" data-page="creator">${icon.box} ${t("Abrir Criador")}</button>
      <button class="btn primary" data-action="refresh">${icon.refresh} ${t("Atualizar catálogo")}</button>
    `)}
    <div class="stats creator-stats">
      <div class="stat">
        <span class="stat-label">${t("Pacotes disponíveis")}</span>
        <div class="stat-value">${stats.available}<small>${plural(stats.available, "pacote", "pacotes")}</small></div>
        <span class="stat-note">${t("no catálogo")}</span>
      </div>
      <div class="stat">
        <span class="stat-label">${t("Já instalados")}</span>
        <div class="stat-value">${stats.installed}<small>${plural(stats.installed, "pacote", "pacotes")}</small></div>
        <span class="stat-note">${t("neste computador")}</span>
      </div>
      <div class="stat">
        <span class="stat-label">${t("Atualizações")}</span>
        <div class="stat-value">${stats.updates}<small>${plural(stats.updates, "atualização", "atualizações")}</small></div>
        <span class="stat-note">${t("disponíveis")}</span>
      </div>
      <div class="stat">
        <span class="stat-label">${t("Conteúdo")}</span>
        <div class="stat-value">${totalContent}<small>${plural(totalContent, "item", "itens")}</small></div>
        <span class="stat-note">${t("personas, prompts, skills e presets")}</span>
      </div>
    </div>
    <p class="card-note">${t("Baixe um JSON com o catálogo e os metadados dos pacotes instalados. Não inclui conversas nem chaves.")}</p>
    ${state.toolsError
      ? `<div class="hint-box warn"><strong>${t("Não consegui carregar o catálogo.")}</strong></div>`
      : ""}
    ${packs.length
      ? `<div class="pack-grid">${packs.map(toolCardHtml).join("")}</div>`
      : `<div class="empty-state card creator-empty">
          <div class="model-icon">${icon.box}</div>
          <strong>${t("O catálogo está vazio.")}</strong>
          <p>${t("Novos pacotes curados aparecerão aqui nas próximas atualizações.")}</p>
          <div class="empty-actions">
            <button class="btn ghost" data-action="navigate" data-page="creator">${icon.box} ${t("Abrir Criador")}</button>
          </div>
        </div>`}
    <div class="hint-box mt-20">
      <strong>${t("Catálogo local e curado:")}</strong> ${t("Os pacotes vêm com o aplicativo e funcionam offline. Nada é executado; ao instalar, o conteúdo entra na sua biblioteca do Criador.")}
    </div>`;
}

function toolContentsHtml(entry) {
  const groups = [
    [t("Personas"), entry.contents?.personas ?? []],
    [t("Prompts"), entry.contents?.prompts ?? []],
    [t("Skills"), entry.contents?.skills ?? []],
    [t("Presets"), entry.contents?.presets ?? []]
  ].filter(([, items]) => items.length);
  if (!groups.length) return "";
  return `
    <div class="tool-contents">
      <strong>${t("Conteúdo do pacote")}</strong>
      ${groups.map(([title, items]) => `
        <div class="tool-contents-group">
          <span>${esc(title)}</span>
          <ul>${items.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>
        </div>`).join("")}
    </div>`;
}

function openToolDetails(id) {
  const entry = (state.tools ?? []).map(toolWithLocalState).find((item) => item.id === id);
  if (!entry) return;
  const status = toolStatus(entry);
  openModal({
    title: entry.name,
    subtitle: `${t("por {author}", { author: entry.author })} · v${entry.version}`,
    iconHtml: icon.box,
    wide: true,
    body: `
      <div class="tool-details">
        <div class="tool-details-cover">${toolCoverHtml(entry, "tool-details-img")}</div>
        <div class="tool-details-copy">
          <div class="tool-details-badges">
            <span class="badge ${status.tone}">${esc(status.label)}</span>
            ${entry.featured ? `<span class="badge accent">${t("Destaque")}</span>` : ""}
          </div>
          <p>${esc(entry.description)}</p>
          ${packTagsHtml(entry.tags, 8)}
          <div class="kv-list">
            <div class="kv"><span>${t("Licença")}</span><span>${esc(entry.license || t("Não informada"))}</span></div>
            <div class="kv"><span>${t("Idioma")}</span><span>${esc(packLanguageLabel(entry.language))}</span></div>
            <div class="kv"><span>${t("Tamanho")}</span><span>${formatBytes(entry.bytes)}</span></div>
            <div class="kv"><span>${t("Status")}</span><span>${esc(status.label)}</span></div>
          </div>
          ${toolContentsHtml(entry)}
          <p class="hint">${t("Este pacote é conteúdo declarativo. Nada é executado.")}</p>
        </div>
      </div>`,
    footer: `
      <button class="btn ghost" data-action="close-modal">${t("Fechar")}</button>
      ${entry.installed ? `<button class="btn subtle" data-action="apply-pack" data-pack="${esc(entry.id)}">${icon.spark} ${t("Aplicar a um perfil")}</button>` : ""}
      ${toolActionHtml(entry, false)}`
  });
}

async function doInstallTool(id, replace) {
  try {
    await api("/api/tools/install", {
      method: "POST",
      body: { id, replace }
    });
    await Promise.all([reloadPacks(), reloadTools()]);
    closeModal();
    toast(replace ? t("Pacote atualizado.") : t("Pacote instalado."));
  } catch (error) {
    toast(error.message, true);
  }
}

function confirmToolInstall(entry) {
  const updating = entry.updateAvailable;
  const message = updating
    ? t('O pacote "{name}" será atualizado para a versão {version}.', { name: entry.name, version: entry.version })
    : t('O pacote "{name}" já está instalado. Deseja substituí-lo pela versão do catálogo?', { name: entry.name });
  confirmAction = () => doInstallTool(entry.id, true);
  openModal({
    title: updating ? t("Atualizar pacote") : t("Substituir pacote"),
    subtitle: t("O conteúdo atual será substituído."),
    iconHtml: icon.download,
    body: `<p class="modal-text">${esc(message)}</p>`,
    footer: `
      <button class="btn ghost" data-action="close-modal">${t("Cancelar")}</button>
      <button class="btn primary" data-action="confirm">${updating ? t("Atualizar pacote") : t("Substituir pacote")}</button>`
  });
}

async function installTool(id) {
  const entry = (state.tools ?? []).map(toolWithLocalState).find((item) => item.id === id);
  if (!entry) return;
  if (entry.installed) {
    confirmToolInstall(entry);
    return;
  }
  await doInstallTool(entry.id, false);
}

async function reloadTools() {
  const data = await api("/api/tools");
  state.tools = data.packs ?? [];
  state.toolsStats = data.stats ?? null;
  state.toolsError = data.error ?? "";
  state.toolsMeta = {
    format: data.format ?? state.toolsMeta?.format ?? "orbe-tools",
    schemaVersion: data.schemaVersion ?? state.toolsMeta?.schemaVersion ?? 1,
    updatedAt: data.updatedAt ?? null
  };
  render();
}

/* ------------------------------- Comunidade ------------------------------- */

const COMMUNITY_ISSUE_TEMPLATE = "https://github.com/DuckGuy594/JennyAI/issues/new?template=orbe-tools-submission.yml";

function communitySelectedPack() {
  const packs = state.packs ?? [];
  return packs.find((pack) => pack.id === state.communityPack) ?? packs[0] ?? null;
}

function communityPackPreviewHtml(pack) {
  if (!pack) return "";
  return `
    <div class="community-pack-preview">
      <div class="community-pack-preview-head">
        <div>
          <strong>${esc(pack.name)}</strong>
          <span>${esc(t("por {author}", { author: pack.author }))} · v${esc(pack.version)}</span>
        </div>
        <span class="badge">${esc(packKindLabel(pack.kind))}</span>
      </div>
      ${pack.description ? `<p>${esc(pack.description)}</p>` : ""}
      <div class="kv-list">
        <div class="kv"><span>${t("Licença")}</span><span>${esc(pack.license || t("Não informada"))}</span></div>
        <div class="kv"><span>${t("Idioma")}</span><span>${esc(packLanguageLabel(pack.language))}</span></div>
        <div class="kv"><span>${t("Conteúdo")}</span><span>${packCountsHtml(pack.counts)}</span></div>
      </div>
      ${packTagsHtml(pack.tags, 6)}
    </div>`;
}

function communityDeclarationHtml(name, title, description) {
  return `
    <label class="community-declaration">
      <input type="checkbox" name="${esc(name)}" required>
      <span>
        <strong>${esc(title)}</strong>
        <small>${esc(description)}</small>
      </span>
    </label>`;
}

function communityIssueUrl(submission) {
  const title = `[Pack]: ${submission.pack.name} v${submission.pack.version}`;
  return `${COMMUNITY_ISSUE_TEMPLATE}&title=${encodeURIComponent(title)}`;
}

function communityFileBase(submission) {
  const base = `${submission.pack.id}-v${submission.pack.version}`
    .replace(/[^a-z0-9._-]+/gi, "-")
    .replace(/^[-.]+|[-.]+$/g, "");
  return base || "orbe-pack";
}

function communitySubmissionText(submission) {
  const counts = submission.pack.counts ?? {};
  const content = [
    [counts.personas ?? 0, "persona", "personas"],
    [counts.prompts ?? 0, "prompt", "prompts"],
    [counts.skills ?? 0, "skill", "skills"],
    [counts.presets ?? 0, "preset", "presets"]
  ]
    .filter(([count]) => count > 0)
    .map(([count, one, many]) => countText(count, one, many))
    .join(", ");
  return [
    "Orbe Tools submission",
    `Pack: ${submission.pack.name}`,
    `Version: ${submission.pack.version}`,
    `Author: ${submission.pack.author}`,
    `License: ${submission.pack.license}`,
    `Language: ${submission.pack.language}`,
    `Kind: ${submission.pack.kind}`,
    `Tags: ${(submission.pack.tags ?? []).join(", ")}`,
    `Content: ${content || "none"}`,
    `Submission: ${submission.id}`,
    "",
    "Curation notes:",
    submission.notes,
    "",
    "Declarations:",
    "- The content is mine or I have permission to share it: yes",
    "- I take responsibility for what I publish: yes",
    "- SFW, with no personal data, keys or conversations: yes",
    "",
    `Attach the .orbe file (${communityFileBase(submission)}.orbe) to this issue.`
  ].join("\n");
}

const COMMUNITY_WARNING_LABELS = Object.freeze({
  email: "e-mail",
  windowsPath: "caminho do Windows",
  apiKey: "chave de API",
  privateKey: "chave privada",
  token: "token",
  secret: "segredo",
  webhook: "webhook"
});

function communityWarningsText(warnings) {
  return (warnings ?? [])
    .map((code) => t(COMMUNITY_WARNING_LABELS[code] ?? code))
    .join(", ");
}

function communitySubmissionCardHtml(submission) {
  const warnings = submission.warnings ?? [];
  return `
    <article class="community-submission">
      <div class="community-submission-icon">${icon.box}</div>
      <div class="community-submission-main">
        <div class="community-submission-title">
          <strong>${esc(submission.pack.name)}</strong>
          <span class="badge">v${esc(submission.pack.version)}</span>
          <span class="badge success">${t("Preparado")}</span>
        </div>
        <span class="community-submission-meta">${esc(t("por {author}", { author: submission.pack.author }))} · ${esc(packLanguageLabel(submission.pack.language))} · ${esc(formatDateTime(submission.createdAt))}</span>
        <p class="community-submission-notes">${esc(submission.notes)}</p>
        <div class="pack-counts">${packCountsHtml(submission.pack.counts)}</div>
        ${warnings.length
          ? `<div class="community-submission-warning">
              <strong>${t("Possível dado sensível no envio")}</strong>
              <span>${esc(t("Revise o pacote e as notas antes de abrir a issue: {kinds}. O envio continua válido.", { kinds: communityWarningsText(warnings) }))}</span>
            </div>`
          : ""}
      </div>
      <div class="community-submission-actions">
        <button class="btn ghost small" data-action="community-download" data-kind="pack" data-submission="${esc(submission.id)}">${icon.download} ${t("Baixar .orbe")}</button>
        <button class="btn ghost small" data-action="community-download" data-kind="json" data-submission="${esc(submission.id)}">${icon.download} ${t("Baixar JSON")}</button>
        <button class="btn subtle small" data-action="community-copy" data-submission="${esc(submission.id)}">${icon.copy} ${t("Copiar texto")}</button>
        <a class="btn primary small" href="${esc(communityIssueUrl(submission))}" target="_blank" rel="noreferrer">${icon.external} ${t("Abrir issue")}</a>
        <button class="icon-btn danger-icon" data-action="community-delete" data-submission="${esc(submission.id)}" title="${t("Excluir envio")}" aria-label="${esc(t("Excluir envio"))}">${icon.trash}</button>
      </div>
    </article>`;
}

function renderCommunity() {
  const packs = state.packs ?? [];
  const selected = communitySelectedPack();
  const submissions = state.community ?? [];
  const notes = state.communityMeta?.notes ?? { min: 20, max: 1200 };
  const noticeVersion = state.communityMeta?.noticeVersion ?? 1;
  const limit = state.communityStats?.limit ?? 40;
  const form = packs.length
    ? `
      <form data-form="community-submit" class="stack community-form">
        <label class="field">
          <span>${t("Pacote")}</span>
          <select name="packId" data-change="community-pack">
            ${packs.map((pack) => `<option value="${esc(pack.id)}" ${pack.id === selected?.id ? "selected" : ""}>${esc(pack.name)} · v${esc(pack.version)}</option>`).join("")}
          </select>
        </label>
        ${communityPackPreviewHtml(selected)}
        <label class="field">
          <span>${t("Notas para a curadoria")}</span>
          <textarea name="notes" required minlength="${notes.min}" maxlength="${notes.max}" placeholder="${esc(t("Explique o que o pacote contém, para quem ele é e qual é a licença."))}">${esc(state.communityNotes)}</textarea>
          <small class="hint">${t("Mínimo de {count} caracteres.", { count: notes.min })}</small>
        </label>
        <div class="community-declarations">
          <span class="field-label">${t("Declarações obrigatórias")}</span>
          ${communityDeclarationHtml("ownership", t("O conteúdo é meu ou tenho permissão para compartilhá-lo."), t("A curadoria pode recusar conteúdo sem licença clara."))}
          ${communityDeclarationHtml("responsibility", t("Assumo responsabilidade pelo que publico."), t("O envio é público e leva seu nome de autor no pacote."))}
          ${communityDeclarationHtml("sfw", t("O envio é SFW e não contém dados pessoais, chaves ou conversas."), t("Não inclua logs, caminhos do seu PC, tokens ou conteúdo adulto."))}
        </div>
        <input type="hidden" name="noticeVersion" value="${esc(noticeVersion)}">
        <div class="community-form-actions">
          <button class="btn primary" type="submit">${icon.upload} ${t("Preparar envio local")}</button>
          <span class="hint">${t("Nada é enviado até você abrir a issue e anexar o .orbe.")}</span>
        </div>
      </form>`
    : `
      <div class="empty-state creator-empty">
        <div class="model-icon">${icon.box}</div>
        <strong>${t("Nenhum pacote instalado ainda.")}</strong>
        <p>${t("Crie ou importe um .orbe no Criador.")}</p>
        <div class="empty-actions">
          <button class="btn ghost" data-action="navigate" data-page="creator">${icon.box} ${t("Abrir Criador")}</button>
        </div>
      </div>`;

  return `
    ${pageHead("Comunidade", t("Publicação da comunidade"), t("Prepare um pacote .orbe instalado para a curadoria. Gratuito, sem conta e sem checkout."), `
      <button class="btn ghost" data-action="refresh">${icon.refresh} ${t("Atualizar")}</button>
      <button class="btn primary" data-action="navigate" data-page="creator">${icon.box} ${t("Abrir Criador")}</button>
    `)}
    ${state.communityError
      ? `<div class="hint-box warn"><strong>${t("Não consegui carregar os envios da comunidade.")}</strong> ${esc(state.communityError)}</div>`
      : ""}
    <div class="community-layout">
      <section class="card community-builder">
        <div class="card-head">
          <div>
            <h2>${t("Preparar envio")}</h2>
            <p>${t("Escolha um pacote da sua biblioteca, escreva notas para a curadoria e confirme as declarações.")}</p>
          </div>
          <span class="badge accent">${t("Curadoria manual")}</span>
        </div>
        <div class="hint-box warn community-responsibility">
          <strong>${t("Os criadores são responsáveis pelo que publicam.")}</strong>
          <p>${t("Envie apenas conteúdo SFW. Não inclua dados pessoais, chaves de API, conversas ou arquivos de log.")}</p>
        </div>
        ${form}
      </section>
      <aside class="card community-notice">
        <div class="model-icon">${icon.shield}</div>
        <h2>${t("Antes de enviar")}</h2>
        <ul class="community-rules">
          <li>${t("O envio é local: nada é publicado automaticamente. Você baixa os arquivos e abre uma issue pública no GitHub.")}</li>
          <li>${t("Envios só entram no catálogo depois de curadoria manual.")}</li>
          <li>${t("Sem conta, sem pagamento e sem upload automático.")}</li>
        </ul>
        <a class="btn ghost small" href="${COMMUNITY_ISSUE_TEMPLATE}" target="_blank" rel="noreferrer">${icon.external} ${t("Modelo de envio no GitHub")}</a>
      </aside>
    </div>
    <section class="community-submissions">
      <div class="community-submissions-head">
        <div>
          <h2>${t("Envios preparados")}</h2>
          <p>${t("Arquivos locais neste computador. Limite de {limit} envios preparados.", { limit })}</p>
        </div>
        <span class="badge">${formatNumber(submissions.length)} ${t("preparados")}</span>
      </div>
      ${submissions.length
        ? `<div class="community-submission-list">${submissions.map(communitySubmissionCardHtml).join("")}</div>`
        : `<div class="empty-state card creator-empty">
            <div class="model-icon">${icon.shield}</div>
            <strong>${t("Nenhum envio preparado ainda.")}</strong>
            <p>${t("Escolha um pacote acima para começar.")}</p>
          </div>`}
    </section>`;
}

async function reloadCommunity() {
  const data = await api("/api/community");
  state.community = data.submissions ?? [];
  state.communityStats = data.stats ?? null;
  state.communityError = "";
  state.communityMeta = {
    format: data.format ?? "orbe-community-submission",
    schemaVersion: data.schemaVersion ?? 1,
    noticeVersion: data.noticeVersion ?? 1,
    notes: data.notes ?? { min: 20, max: 1200 }
  };
  const packs = state.packs ?? [];
  if (state.communityPack && !packs.some((pack) => pack.id === state.communityPack)) {
    state.communityPack = packs[0]?.id ?? "";
  }
}

async function submitCommunity(form) {
  const elements = form.elements;
  const packId = String(elements.namedItem("packId")?.value ?? "").trim();
  const notes = String(elements.namedItem("notes")?.value ?? "");
  state.communityNotes = notes;
  if (!packId) {
    toast(t("Escolha um pacote antes de preparar o envio."), true);
    return;
  }

  try {
    const created = await api("/api/community/submissions", {
      method: "POST",
      body: {
        packId,
        notes,
        noticeVersion: Number(elements.namedItem("noticeVersion")?.value ?? 1),
        declarations: {
          ownership: Boolean(elements.namedItem("ownership")?.checked),
          responsibility: Boolean(elements.namedItem("responsibility")?.checked),
          sfw: Boolean(elements.namedItem("sfw")?.checked)
        }
      }
    });
    await reloadCommunity();
    state.communityNotes = "";
    render();
    const warnings = created?.submission?.warnings ?? [];
    toast(warnings.length
      ? t("Envio preparado com avisos. Revise os possíveis dados sensíveis antes de abrir a issue.")
      : t("Envio preparado. Baixe o .orbe e abra a issue para enviar à curadoria."));
  } catch (error) {
    toast(error.errors?.[0]?.message || error.message || t("Não consegui preparar o envio."), true);
  }
}

async function downloadCommunityFile(submissionId, kind) {
  const submission = (state.community ?? []).find((item) => item.id === submissionId);
  if (!submission) return;
  const suffix = kind === "pack" ? "pack" : "export";
  const response = await fetch(`/api/community/submissions/${encodeURIComponent(submissionId)}/${suffix}`, {
    headers: UI_HEADER
  });
  if (!response.ok) {
    let message = `Erro HTTP ${response.status}`;
    try {
      message = (await response.json()).message || message;
    } catch {
      // mantém a mensagem padrão
    }
    throw new Error(message);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${communityFileBase(submission)}.${kind === "pack" ? "orbe" : "json"}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(kind === "pack" ? t("Pacote do envio baixado.") : t("Envio baixado."));
}

async function copyCommunitySubmission(submissionId) {
  const submission = (state.community ?? []).find((item) => item.id === submissionId);
  if (!submission) return;
  await copyText(communitySubmissionText(submission));
}

function deleteCommunitySubmission(submissionId) {
  const submission = (state.community ?? []).find((item) => item.id === submissionId);
  if (!submission) return;
  openConfirm({
    title: t("Excluir envio preparado"),
    message: t('O envio de "{name}" será removido deste computador. O pacote original continua na biblioteca.', { name: submission.pack.name }),
    confirmLabel: t("Excluir envio"),
    onConfirm: async () => {
      await api(`/api/community/submissions/${encodeURIComponent(submissionId)}`, { method: "DELETE" });
      await reloadCommunity();
      render();
      toast(t("Envio excluído."));
    }
  });
}

/* --------------------- Aviso 18+, backup e diagnóstico --------------------- */

function ageNoticeAccepted() {
  const settings = state.settings ?? {};
  return settings.ageNoticeAccepted === true
    && Number(settings.ageNoticeVersion) >= AGE_NOTICE_VERSION;
}

function maybeShowAgeNotice() {
  if (state.ageBlocked || state.ageGateOpen || ageNoticeAccepted()) return;
  openAgeNotice();
}

function openAgeNotice({ review = false } = {}) {
  const canClose = review && ageNoticeAccepted();
  state.ageGateOpen = !canClose;
  openModal({
    title: t("Aviso para adultos (18+)"),
    subtitle: t("Leia antes de continuar."),
    iconHtml: icon.warning,
    dismissible: canClose,
    body: `
      <div class="age-gate">
        <p><strong>${t("O Orbe Studio é uma ferramenta para adultos (18+).")}</strong></p>
        <ul>
          <li>${t("O aplicativo não inclui conteúdo adulto. O repositório público e os releases continuam SFW.")}</li>
          <li>${t("Você é responsável pelo conteúdo que importar e por cumprir as leis e as regras dos serviços que usar.")}</li>
          <li>${t("O Orbe Studio é independente e não é afiliado ao Player2, ao Pleasure Horizons ou aos seus criadores.")}</li>
          <li>${t("As chaves de API ficam neste computador. Provedores de nuvem recebem as mensagens quando ativados.")}</li>
        </ul>
      </div>`,
    footer: canClose
      ? `<button class="btn primary" data-action="close-modal">${t("Fechar")}</button>`
      : `<button class="btn ghost" data-action="decline-age">${t("Não aceito")}</button>
         <button class="btn primary" data-action="accept-age">${t("Tenho 18+ e aceito")}</button>`
  });
}

function renderAgeBlocked() {
  return `
    <div class="card boot-error age-blocked">
      <div class="model-icon">${icon.warning}</div>
      <h1>${t("Acesso restrito")}</h1>
      <p>${t("Você precisa ter 18 anos ou mais para usar o Orbe Studio.")}</p>
      <p class="card-note">${t("Revise o aviso e aceite os termos para continuar.")}</p>
      <button class="btn primary" data-action="review-age">${t("Rever aviso")}</button>
    </div>`;
}

async function acceptAgeNotice() {
  const result = await api("/api/settings", {
    method: "PUT",
    body: { ageNoticeAccepted: true, ageNoticeVersion: AGE_NOTICE_VERSION }
  });
  state.settings = result.settings;
  if (state.status?.settings) state.status.settings = result.settings;
  state.ageGateOpen = false;
  state.ageBlocked = false;
  closeModal({ force: true });
  render();
  toast(t("Aviso aceito."));
  if (!maybeShowWizard()) maybeShowHelp();
}

function declineAgeNotice() {
  state.ageGateOpen = false;
  state.ageBlocked = true;
  closeModal({ force: true });
  render();
}

function reviewAgeNotice() {
  if (ageNoticeAccepted()) {
    state.ageBlocked = false;
    render();
  }
  openAgeNotice({ review: true });
}

/* ------------------------------- Ajuda ------------------------------- */

const HELP_SEEN_KEY = "orbe.helpSeen";

function helpWasSeen() {
  return localStorage.getItem(HELP_SEEN_KEY) === "1";
}

function markHelpSeen() {
  localStorage.setItem(HELP_SEEN_KEY, "1");
}

function maybeShowHelp() {
  if (!state.ready || state.ageBlocked || state.ageGateOpen || helpWasSeen()) return;
  if ($("#modal")?.open) return;
  openHelpModal({ firstRun: true });
}

function openHelpModal({ firstRun = false } = {}) {
  if (firstRun) markHelpSeen();
  openModal({
    title: t("Ajuda rápida"),
    subtitle: t("Um guia curto para começar sem medo."),
    iconHtml: icon.help,
    wide: true,
    body: `
      <div class="help-guide">
        <p class="modal-text"><strong>${t("Bem-vindo ao Orbe Studio")}</strong><br>${t("Este painel conversa com o JennyAI no seu PC. Por padrão, nada sai da sua máquina.")}</p>
        <h3>${t("O que cada aba faz")}</h3>
        <div class="help-pages">
          <div><strong>${t("Visão geral")}</strong><span>${t("Visão geral: status do gateway, do Ollama e atalhos rápidos.")}</span></div>
          <div><strong>${t("Agentes")}</strong><span>${t("Agentes: escolha o modelo, a potência e o prompt de cada personagem.")}</span></div>
          <div><strong>${t("Modelos")}</strong><span>${t("Modelos: veja o que está instalado e copie o comando para baixar outros.")}</span></div>
          <div><strong>${t("Biblioteca")}</strong><span>${t("Biblioteca: modelos e presets SFW recomendados para o seu hardware.")}</span></div>
          <div><strong>${t("Potência")}</strong><span>${t("Potência: presets e ajustes finos de contexto, criatividade e threads.")}</span></div>
          <div><strong>${t("Conversa")}</strong><span>${t("Conversa: teste as respostas sem abrir o Minecraft.")}</span></div>
          <div><strong>${t("Criador")}</strong><span>${t("Criador: monte pacotes .orbe com personas, prompts e skills.")}</span></div>
          <div><strong>${t("Modelos 3D")}</strong><span>${t("Modelos 3D: abra .bbmodel, .glb ou .gltf e veja animações sem sair do PC.")}</span></div>
          <div><strong>Orbe Tools</strong><span>${t("Orbe Tools: catálogo offline de pacotes prontos.")}</span></div>
          <div><strong>${t("Comunidade")}</strong><span>${t("Comunidade: prepare envios .orbe, abra a issue de curadoria e acompanhe os arquivos locais.")}</span></div>
          <div><strong>${t("Configurações")}</strong><span>${t("Configurações: voz, idioma, tema, backup automático, diagnóstico e aviso 18+.")}</span></div>
        </div>
        <h3>${t("Primeiros passos")}</h3>
        <ol class="help-steps">
          <li>${t("Instale o Ollama e baixe um modelo. Para animações, use qwen2.5:3b ou maior.")}</li>
          <li>${t("No JennyAI, use baseUrl http://127.0.0.1:4316/v1 e voiceId orbe (ou vazio no addon 2.2.3+); enableVoice false desliga a fala.")}</li>
          <li>${t("Abra a Conversa para testar ou entre no jogo e fale perto da personagem.")}</li>
        </ol>
        <p class="card-note">${t("Dica: o botão ? no topo reabre esta ajuda.")}</p>
      </div>`,
    footer: `<button class="btn ghost" data-action="open-wizard">${icon.spark} ${t("Refazer configuração")}</button>
             <button class="btn primary" data-action="close-modal">${t("Entendi")}</button>`
  });
}

/* ------------------------- Assistente de configuração ------------------------- */

const WIZARD_DONE_KEY = "orbe.wizardDone";
const WIZARD_STEPS = ["welcome", "backend", "voice", "addon", "done"];

function wizardWasDone() {
  return localStorage.getItem(WIZARD_DONE_KEY) === "1";
}

function markWizardDone() {
  localStorage.setItem(WIZARD_DONE_KEY, "1");
}

function wizardModelInstalled(name, installed) {
  if (!name) return false;
  if (installed.has(name) || installed.has(`${name}:latest`)) return true;
  return [...installed].some((item) => item.startsWith(`${name}:`) || item.startsWith(`${name}-`));
}

function wizardStatusRow(tone, title, detail = "", actionHtml = "") {
  return `
    <div class="health-item ${esc(tone)}">
      <span class="health-dot">${tone === "success" ? icon.check : tone === "warn" ? icon.warning : icon.info}</span>
      <div class="health-copy">
        <strong>${esc(title)}</strong>
        ${detail ? `<span>${detail}</span>` : ""}
      </div>
      ${actionHtml}
    </div>`;
}

function loadWizardLibrary(force = false) {
  if (force) state.wizardLibrary = null;
  if (state.wizardLibrary) return Promise.resolve(state.wizardLibrary);
  if (wizardLibraryPromise) return wizardLibraryPromise;
  wizardLibraryPromise = api("/api/library")
    .then((data) => {
      state.wizardLibrary = data;
      return data;
    })
    .catch(() => null)
    .finally(() => {
      wizardLibraryPromise = null;
    });
  return wizardLibraryPromise;
}

async function refreshWizardBackend() {
  if (state.wizardBusy) return;
  state.wizardBusy = true;
  try {
    await Promise.all([
      loadOllamaStatus(),
      refreshModels({ silent: true }),
      loadWizardLibrary(true)
    ]);
  } finally {
    state.wizardBusy = false;
  }
  if (state.wizardOpen && state.wizardStep === "backend") renderWizard();
}

async function refreshWizardVoice() {
  await refreshTtsStatus();
  if (state.wizardOpen && state.wizardStep === "voice") renderWizard();
}

async function refreshWizardAddon() {
  await refreshStatus();
  if (state.wizardOpen && state.wizardStep === "addon") renderWizard();
}

function maybeShowWizard() {
  if (!state.ready || state.ageBlocked || state.ageGateOpen || wizardWasDone()) return false;
  if ($("#modal")?.open) return false;
  openWizard("welcome");
  return true;
}

function openWizard(step = "welcome") {
  if (!state.ready) return;
  if (step === "welcome") state.wizardVoiceOk = false;
  state.wizardOpen = true;
  state.wizardStep = step;
  renderWizard();
  if (step === "backend") refreshWizardBackend();
  else if (step === "voice") refreshWizardVoice();
  else if (step === "addon") refreshWizardAddon();
}

function renderWizard() {
  const index = Math.max(0, WIZARD_STEPS.indexOf(state.wizardStep));
  openModal({
    title: t("Assistente de configuração"),
    subtitle: t("Três passos para conversar no jogo."),
    iconHtml: icon.spark,
    wide: true,
    body: `${wizardProgressHtml(index)}${wizardBody(state.wizardStep)}`,
    footer: wizardFooter(state.wizardStep)
  });
}

function wizardProgressHtml(index) {
  const labels = [t("Boas-vindas"), t("Backend"), t("Voz"), t("Conexão"), t("Pronto")];
  return `
    <div class="wizard-progress" role="list" aria-label="${esc(t("Etapa {current} de {total}", { current: index + 1, total: labels.length }))}">
      ${labels.map((label, position) => `
        <span class="wizard-progress-step ${position < index ? "done" : position === index ? "active" : ""}" role="listitem">
          <span>${position + 1}</span>${esc(label)}
        </span>`).join("")}
    </div>`;
}

function wizardFooter(step) {
  if (step === "welcome") {
    return `<button class="btn ghost" data-action="wizard-skip">${t("Pular por enquanto")}</button>
            <button class="btn primary" data-action="wizard-next">${t("Começar")}</button>`;
  }
  if (step === "done") {
    return `<button class="btn ghost" data-action="wizard-finish">${t("Concluir")}</button>
            <button class="btn primary" data-action="wizard-open-chat">${icon.chat} ${t("Abrir conversa")}</button>`;
  }
  return `<button class="btn ghost" data-action="wizard-back">${t("Voltar")}</button>
          <button class="btn ghost" data-action="wizard-skip">${t("Pular")}</button>
          <button class="btn primary" data-action="wizard-next">${t("Continuar")}</button>`;
}

function wizardBody(step) {
  if (step === "backend") return wizardBackendBody();
  if (step === "voice") return wizardVoiceBody();
  if (step === "addon") return wizardAddonBody();
  if (step === "done") return wizardDoneBody();
  return wizardWelcomeBody();
}

function wizardWelcomeBody() {
  return `
    <div class="wizard-intro">
      <div class="model-icon">${icon.spark}</div>
      <div>
        <p class="modal-text"><strong>${t("Bem-vindo ao Orbe Studio")}</strong></p>
        <p class="modal-text">${t("Vamos verificar o backend, a voz e a conexão com o jogo. Você pode pular qualquer etapa e refazer depois na Ajuda.")}</p>
      </div>
    </div>
    <div class="health-list">
      ${wizardStatusRow("info", t("Backend local"), t("O Ollama roda modelos no seu PC, de graça e sem conta. Se ele já estiver aberto, o Orbe Studio encontra sozinho."))}
      ${wizardStatusRow("info", t("Voz local"), t("Fala no jogo com a voz do Windows, offline e sem custo."))}
      ${wizardStatusRow("info", t("Conexão com o jogo"), t("O addon conversa com este painel em 127.0.0.1."))}
    </div>
    <p class="card-note">${t("Nada é enviado para a nuvem neste passo a passo. As chaves de API ficam no seu PC.")}</p>`;
}

function wizardBackendBody() {
  const ollama = state.ollama ?? {};
  const online = Boolean(ollama.online);
  const installed = new Set((ollama.models ?? []).map((model) => model.name).filter(Boolean));
  const library = state.wizardLibrary;
  const recommendation = library?.recommendation;
  const recommended = (library?.models ?? []).find((model) => model.id === recommendation?.modelId) ?? null;
  const defaultModel = state.settings?.defaultModel || state.models?.defaultModel || "";
  const modelName = defaultModel || recommended?.name || "";
  const ready = wizardModelInstalled(modelName, installed);
  const installedLabel = countText(installed.size, "modelo instalado", "modelos instalados");
  const rows = [];

  if (online) {
    rows.push(wizardStatusRow("success", t("Ollama online"), esc(ollama.url || "")));
  } else {
    rows.push(wizardStatusRow("warn", t("Ollama offline"), esc(ollama.error || t("O Ollama não está aberto. Abra o aplicativo e tente de novo."))));
  }

  if (online) {
    if (ready) {
      rows.push(wizardStatusRow("success", t("Modelo pronto"), `${esc(modelName)}<br>${esc(installedLabel)}`));
    } else if (recommended) {
      const size = recommended.sizeGb ? `~${formatGb(recommended.sizeGb)} GB` : "";
      rows.push(wizardStatusRow("warn", t("Recomendado para este PC"), `${esc(recommended.name)}${size ? ` · ${esc(size)}` : ""}<br>${esc(installedLabel)}`));
    } else {
      rows.push(wizardStatusRow("warn", t("Nenhum modelo baixado ainda."), esc(installedLabel)));
    }
  }

  const actions = [];
  if (!online) {
    actions.push(`<button class="btn primary small" data-action="wizard-start-ollama" ${state.ollamaBusy ? "disabled" : ""}>${icon.spark} ${t("Abrir Ollama")}</button>`);
    actions.push(`<button class="btn ghost small" data-action="wizard-refresh-backend">${icon.refresh} ${t("Tentar de novo")}</button>`);
    actions.push(`<a class="btn ghost small" href="https://ollama.com/download" target="_blank" rel="noreferrer">${icon.external} ${t("Baixar o Ollama")}</a>`);
  } else if (!ready && recommended) {
    actions.push(`<button class="btn primary small" data-action="wizard-pull" data-model="${esc(recommended.name)}" ${state.pull ? "disabled" : ""}>${icon.download} ${esc(t("Baixar {model}", { model: recommended.name }))}</button>`);
    actions.push(`<button class="btn ghost small" data-action="wizard-refresh-backend">${icon.refresh} ${t("Atualizar")}</button>`);
  } else {
    actions.push(`<button class="btn ghost small" data-action="wizard-refresh-backend">${icon.refresh} ${t("Atualizar")}</button>`);
  }

  return `
    <div class="health-list">${rows.join("")}</div>
    <div class="wizard-actions">${actions.join("")}</div>
    <p class="card-note">${t("Você pode continuar sem modelo e configurar depois em Configurações.")}</p>
    <p class="card-note">${t("Se você já usa um provedor de nuvem, pode pular esta etapa.")}</p>`;
}

function wizardVoiceBody() {
  const tts = state.tts ?? {};
  const enabled = tts.enabled !== false;
  const available = Boolean(tts.available);
  const voice = tts.voice || "";
  const engine = tts.engine === "piper" ? "Piper" : "Windows SAPI";
  const reason = !enabled
    ? t("A voz está desativada. Ative para ouvir as personagens no jogo.")
    : tts.reason === "voice_not_found"
      ? t("A voz escolhida não foi encontrada. Escolha outra voz nas Configurações.")
      : tts.reason === "piper_missing"
        ? t("O Piper está selecionado, mas o executável ou a voz não foi configurado.")
        : tts.reason === "no_voice"
          ? t("O Windows não tem uma voz pt-BR instalada. Instale em Configurações do Windows > Hora e idioma > Fala, ou configure o Piper.")
          : t("Não encontrei uma voz local pronta. Confira as Configurações de voz do Windows ou do Piper.");

  const rows = [];
  if (!enabled) {
    rows.push(wizardStatusRow("warn", t("Voz desativada"), esc(reason)));
  } else if (available) {
    rows.push(wizardStatusRow("success", t("Voz pronta"), `${esc(voice)} · ${esc(engine)}`));
  } else {
    rows.push(wizardStatusRow("warn", t("Voz não configurada"), esc(reason)));
  }
  if (state.wizardVoiceOk) {
    rows.push(wizardStatusRow("success", t("Voz testada."), esc(voice || engine)));
  }

  const actions = [];
  if (!enabled) {
    actions.push(`<button class="btn primary small" data-action="wizard-enable-voice">${icon.spark} ${t("Ativar voz local")}</button>`);
  } else {
    actions.push(`<button class="btn primary small" data-action="wizard-test-voice">${icon.spark} ${t("Testar voz")}</button>`);
  }
  actions.push(`<button class="btn ghost small" data-action="wizard-open-settings">${icon.sliders} ${t("Abrir configurações")}</button>`);

  return `
    <div class="health-list">${rows.join("")}</div>
    <div class="wizard-actions">${actions.join("")}</div>
    <p class="card-note">${t("Se a voz não tocar, confira as configurações de áudio do Windows.")}</p>`;
}

function wizardAddonBody() {
  const client = clientInfo();
  const tokenInfo = gatewayTokenInfo();
  const rows = [
    wizardStatusRow(
      client.connected ? "success" : "warn",
      client.connected ? t("Addon conectado") : t("Aguardando o addon"),
      client.connected
        ? esc(t("Última chamada {when} ({route}).", { when: client.when, route: client.route }))
        : esc(t("Abra o jogo para testar a conexão."))
    )
  ];
  return `
    <div class="health-list">${rows.join("")}</div>
    <div class="base-url">
      <code>${esc(baseUrl())}</code>
      <button class="icon-btn" data-action="copy" data-copy="${esc(baseUrl())}" title="${t("Copiar endereço")}" aria-label="${t("Copiar endereço")}">${icon.copy}</button>
    </div>
    ${gatewayTokenBox()}
    <ol class="steps">
      <li>${t("Abra <code>config/jennyai.json</code> na pasta do JennyAI.")}</li>
      <li>${tokenInfo.configured
        ? t("Defina <code>baseUrl</code> com o endereço acima e cole o token em <code>gameKey</code>.")
        : t("Defina <code>baseUrl</code> com o endereço acima e deixe <code>gameKey</code> vazio.")}</li>
      <li>${t("Deixe <code>voiceId</code> como <code>orbe</code> para ouvir as falas com a voz local; desde o addon 2.2.3, vazio também usa <code>orbe</code>. Use <code>enableVoice: false</code> para desligar.")}</li>
      <li>${t("Entre no mundo e converse com qualquer personagem.")}</li>
    </ol>
    <div class="wizard-actions">
      <button class="btn primary small" data-action="wizard-test-connection" ${state.connectionBusy ? "disabled" : ""}>${icon.spark} ${state.connectionBusy ? t("Testando...") : t("Testar conexão")}</button>
      <button class="btn ghost small" data-action="copy" data-copy="${esc(baseUrl())}">${icon.copy} ${t("Copiar endereço")}</button>
    </div>
    <p class="card-note">${t("A conexão é local. O jogo fala com este PC, não com a internet.")}</p>`;
}

function wizardDoneBody() {
  const ollama = state.ollama ?? {};
  const installed = new Set((ollama.models ?? []).map((model) => model.name).filter(Boolean));
  const defaultModel = state.settings?.defaultModel || state.models?.defaultModel || "";
  const preferredReady = defaultModel ? wizardModelInstalled(defaultModel, installed) : false;
  const backendReady = Boolean(ollama.online) && (preferredReady || installed.size > 0);
  const voiceReady = Boolean(state.tts?.available);
  const addonReady = clientInfo().connected;
  const allReady = backendReady && voiceReady && addonReady;
  const backendDetail = !ollama.online
    ? t("Ollama offline")
    : preferredReady
      ? defaultModel
      : installed.size > 0
        ? countText(installed.size, "modelo instalado", "modelos instalados")
        : t("Nenhum modelo baixado ainda.");
  const rows = [
    wizardStatusRow(backendReady ? "success" : "warn", t("Backend"), esc(backendDetail)),
    wizardStatusRow(
      voiceReady ? "success" : "warn",
      t("Voz"),
      voiceReady ? esc(state.tts?.voice || t("Pronto")) : esc(t("Voz não configurada"))
    ),
    wizardStatusRow(
      addonReady ? "success" : "warn",
      t("Conexão com o jogo"),
      addonReady ? esc(t("Addon conectado")) : esc(t("Aguardando o addon"))
    )
  ];
  return `
    <div class="wizard-intro">
      <div class="model-icon">${allReady ? icon.check : icon.spark}</div>
      <div>
        <p class="modal-text"><strong>${allReady ? t("Tudo pronto") : t("Quase pronto")}</strong></p>
        <p class="modal-text">${t("Você pode refazer este assistente em Ajuda ou Configurações.")}</p>
      </div>
    </div>
    <div class="health-list">${rows.join("")}</div>
    <p class="card-note">${t("Abra a Conversa para testar ou entre no jogo e fale perto da personagem.")}</p>`;
}

function wizardNext() {
  const index = WIZARD_STEPS.indexOf(state.wizardStep);
  if (index < 0 || index >= WIZARD_STEPS.length - 1) return;
  openWizard(WIZARD_STEPS[index + 1]);
}

function wizardBack() {
  const index = WIZARD_STEPS.indexOf(state.wizardStep);
  if (index <= 0) return;
  openWizard(WIZARD_STEPS[index - 1]);
}

function finishWizard({ showHelp = true, goChat = false } = {}) {
  markWizardDone();
  state.wizardOpen = false;
  state.wizardStep = "welcome";
  state.wizardVoiceOk = false;
  closeModal({ force: true });
  if (goChat) {
    navigate("chat");
    return;
  }
  render();
  if (showHelp) maybeShowHelp();
}

async function wizardPullModel(model) {
  const name = String(model ?? "").trim();
  if (!name) return;
  state.wizardStep = "backend";
  await pullModel(name);
  state.wizardLibrary = null;
  openWizard("backend");
}

async function wizardEnableVoice() {
  try {
    const result = await api("/api/settings", {
      method: "PUT",
      body: { ttsEnabled: true }
    });
    state.settings = result.settings;
    if (state.status?.settings) state.status.settings = result.settings;
    await refreshTtsStatus();
    toast(t("Voz ativada."));
  } catch (error) {
    toast(error.message, true);
  }
  if (state.wizardOpen && state.wizardStep === "voice") renderWizard();
}

async function wizardTestVoice(button) {
  if (button) button.disabled = true;
  try {
    const result = await api("/api/tts/test", {
      method: "POST",
      body: { voice: state.tts?.voice ?? "" }
    });
    state.wizardVoiceOk = true;
    playTtsPreview(result.audio);
    toast(t("Reproduzindo a voz local."));
  } catch (error) {
    state.wizardVoiceOk = false;
    toast(error.message, true);
  } finally {
    if (state.wizardOpen && state.wizardStep === "voice") renderWizard();
  }
}

async function wizardTestConnection() {
  await testConnection();
  await refreshStatus();
  if (state.wizardOpen && state.wizardStep === "addon") renderWizard();
}

function wizardOpenSettings() {
  finishWizard({ showHelp: false });
  navigate("settings");
}

async function runAutoBackupNow() {
  const result = await api("/api/backup/auto", { method: "POST", body: {} });
  if (state.status) state.status.autoBackup = result.status;
  render();
  if (result.created) toast(t("Backup automático criado: {file}.", { file: result.file }));
  else toast(t("O intervalo ainda não passou; backup mantido."));
}

async function downloadBackup() {
  const response = await fetch("/api/backup", { headers: UI_HEADER });
  if (!response.ok) {
    let message = t("Não consegui baixar o backup.");
    try {
      const data = await response.json();
      if (data?.message) message = data.message;
    } catch {
      // O corpo pode não ser JSON; mantém a mensagem padrão.
    }
    throw new Error(message);
  }

  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = /filename="([^"]+)"/.exec(disposition);
  const filename = match?.[1] ?? `orbe-studio-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(t("Backup baixado."));
}

function formatFileSize(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return "0 KB";
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function restoreSourceLabel() {
  const source = state.restoreSource;
  if (!source) return "";
  return source.fileName || source.name || t("Arquivo escolhido");
}

function restoreSourceBody() {
  const backup = autoBackupInfo();
  const files = backup.files ?? [];
  return `
    <p class="modal-text">${t("Escolha um backup automático ou um arquivo .json do seu PC. Você verá uma prévia antes de aplicar.")}</p>
    <div class="restore-sources">
      <div class="restore-sources-head">
        <strong>${t("Backups automáticos")}</strong>
        <span class="badge">${formatNumber(files.length)}</span>
      </div>
      ${files.length === 0
        ? `<div class="empty-state"><strong>${t("Nenhum backup automático ainda.")}</strong><p>${t("Use Fazer backup agora ou escolha um arquivo do PC.")}</p></div>`
        : `<div class="restore-file-list">${files.slice(0, 12).map((file) => `
            <button class="restore-file" data-action="restore-pick" data-name="${esc(file.name)}">
              <span class="restore-file-icon">${icon.history}</span>
              <span class="restore-file-copy">
                <strong>${esc(formatDateTime(file.createdAt))}</strong>
                <span>${esc(file.name)}</span>
              </span>
              <span class="restore-file-size">${esc(formatFileSize(file.size))}</span>
              ${icon.chevron}
            </button>`).join("")}</div>`}
      <div class="hero-actions">
        <button class="btn primary" data-action="restore-file">${icon.upload} ${t("Escolher arquivo do PC")}</button>
        <button class="btn ghost" data-action="open-backup-folder">${icon.box} ${t("Abrir pasta de backups")}</button>
      </div>
      <input type="file" id="restore-file-input" accept=".json,application/json" hidden>
    </div>`;
}

function restorePreviewBody() {
  const preview = state.restorePreview;
  const profiles = preview.profileList ?? [];
  const packs = preview.packList ?? [];
  const sections = [
    ["profiles", t("Perfis"), t("Personas, prompts, presets e memória das personagens.")],
    ["history", t("Histórico"), t("Mensagens das conversas. Sem perfis, vale só para personagens que já existem.")],
    ["settings", t("Configurações"), t("Modelo padrão, idioma, tema, backup e provedores (sem chaves).")],
    ["packs", t("Pacotes"), t("Biblioteca de pacotes .orbe instalados.")]
  ];
  return `
    <button class="btn ghost small mb-20" data-action="restore-back">${icon.chevron} ${t("Escolher outro backup")}</button>
    <div class="restore-preview">
      <div class="restore-preview-head">
        <div class="model-icon">${icon.upload}</div>
        <div>
          <strong>${esc(restoreSourceLabel())}</strong>
          <span>${esc(formatDateTime(preview.createdAt) || t("data desconhecida"))}${preview.appVersion ? ` · v${esc(preview.appVersion)}` : ""}</span>
        </div>
      </div>
      <div class="restore-stats">
        <div><strong>${formatNumber(preview.profiles)}</strong><span>${plural(preview.profiles, "perfil", "perfis")}</span></div>
        <div><strong>${formatNumber(preview.history)}</strong><span>${plural(preview.history, "mensagem", "mensagens")}</span></div>
        <div><strong>${formatNumber(preview.packs)}</strong><span>${plural(preview.packs, "pacote", "pacotes")}</span></div>
        <div><strong>${preview.hasSettings ? t("Sim") : t("Não")}</strong><span>${t("Configurações")}</span></div>
      </div>
      ${profiles.length ? `<div class="restore-list"><strong>${t("Personagens no backup")}</strong>${profiles.slice(0, 8).map((profile) => `<span>${esc(profile.name)} <small>${countText(profile.history, "mensagem", "mensagens")}</small></span>`).join("")}${profiles.length > 8 ? `<span class="restore-more">${t("e mais {count}", { count: profiles.length - 8 })}</span>` : ""}</div>` : ""}
      ${packs.length ? `<div class="restore-list"><strong>${t("Pacotes no backup")}</strong>${packs.slice(0, 6).map((pack) => `<span>${esc(pack.name)} <small>v${esc(pack.version)}</small></span>`).join("")}${packs.length > 6 ? `<span class="restore-more">${t("e mais {count}", { count: packs.length - 6 })}</span>` : ""}</div>` : ""}
    </div>
    <div class="restore-sections">
      ${sections.map(([id, label, hint]) => `
        <button class="restore-section ${state.restoreSections[id] ? "selected" : ""}" data-action="restore-section" data-section="${id}">
          <span class="restore-check">${state.restoreSections[id] ? icon.check : ""}</span>
          <span><strong>${label}</strong><small>${hint}</small></span>
        </button>`).join("")}
    </div>
    <div class="hint-box restore-warning">
      <strong>${t("Antes de restaurar:")}</strong> ${t("as seções desmarcadas ficam como estão agora. Uma cópia de segurança é criada automaticamente; chaves de API não entram no backup.")}
    </div>`;
}

function restoreModalBody() {
  return state.restorePreview ? restorePreviewBody() : restoreSourceBody();
}

function restoreModalFooter() {
  if (!state.restorePreview) {
    return `<button class="btn ghost" data-action="close-modal">${t("Cancelar")}</button>`;
  }
  const any = Object.values(state.restoreSections).some(Boolean);
  return `
    <button class="btn ghost" data-action="close-modal">${t("Cancelar")}</button>
    <button class="btn primary" data-action="restore-confirm" ${state.restoreBusy || !any ? "disabled" : ""}>${state.restoreBusy ? t("Restaurando...") : t("Restaurar selecionados")}</button>`;
}

function renderRestoreModal() {
  const modal = $("#modal");
  if (!modal?.open) return;
  const body = $("#modal-body");
  if (body) body.innerHTML = restoreModalBody();
  const footer = modal.querySelector(".modal-footer");
  if (footer) footer.innerHTML = restoreModalFooter();
}

function openRestoreModal() {
  state.restoreSource = null;
  state.restorePreview = null;
  state.restoreBusy = false;
  state.restoreSections = { profiles: true, history: true, settings: true, packs: true };
  openModal({
    title: t("Restaurar backup"),
    subtitle: t("Escolha um backup local ou um arquivo do PC."),
    iconHtml: icon.upload,
    wide: true,
    body: restoreModalBody(),
    footer: restoreModalFooter()
  });
}

async function loadRestorePreview(source) {
  const payload = source.name ? { name: source.name } : { backup: source.backup };
  const result = await api("/api/backup/preview", { method: "POST", body: payload });
  const preview = result.preview;
  state.restoreSource = source;
  state.restorePreview = preview;
  state.restoreSections = {
    profiles: preview.profiles > 0,
    history: preview.history > 0,
    settings: preview.hasSettings,
    packs: preview.packs > 0
  };
  renderRestoreModal();
}

function toggleRestoreSection(section) {
  if (!Object.hasOwn(state.restoreSections, section)) return;
  state.restoreSections[section] = !state.restoreSections[section];
  renderRestoreModal();
}

async function performRestore() {
  if (!state.restoreSource || state.restoreBusy) return;
  const sections = { ...state.restoreSections };
  if (!Object.values(sections).some(Boolean)) return;
  state.restoreBusy = true;
  renderRestoreModal();
  try {
    const body = state.restoreSource.name
      ? { name: state.restoreSource.name, sections }
      : { backup: state.restoreSource.backup, sections };
    const result = await api("/api/restore", { method: "POST", body });
    state.restoreBusy = false;
    closeModal();
    await loadAll();
    toast(result?.safetyBackup
      ? t("Backup restaurado. Cópia de segurança: {file}.", { file: result.safetyBackup })
      : t("Backup restaurado."));
    if (result?.warnings?.length) {
      window.setTimeout(() => {
        toast(t("{count} aviso(s) durante a restauração.", { count: result.warnings.length }), true);
      }, 600);
    }
  } catch (error) {
    state.restoreBusy = false;
    renderRestoreModal();
    toast(error.message, true);
  }
}

async function handleRestoreFile(file) {
  if (!file) return;
  let backup;
  try {
    backup = JSON.parse(await file.text());
  } catch {
    toast(t("Arquivo de backup inválido."), true);
    return;
  }
  if (!backup || typeof backup !== "object" || backup.format !== "orbe-backup") {
    toast(t("Arquivo de backup inválido."), true);
    return;
  }
  try {
    await loadRestorePreview({ backup, fileName: file.name });
  } catch (error) {
    toast(error.message, true);
  }
}

async function openBackupFolder() {
  if (window.orbe?.openBackupFolder) {
    const result = await window.orbe.openBackupFolder();
    if (result) toast(result, true);
    return;
  }
  const directory = autoBackupInfo().directory;
  if (!directory) {
    toast(t("Abra a pasta indicada em Configurações."), true);
    return;
  }
  await copyText(directory);
  toast(t("Pasta de backups copiada: {path}", { path: directory }));
}

function formatDiagnostics(data) {
  return [
    t("Relatório de diagnóstico do Orbe Studio"),
    `${t("Gerado em")}: ${formatDateTime(data.generatedAt)}`,
    `${t("Versão")}: ${data.app?.version ?? ""}`,
    `${t("Modo")}: ${data.app?.mode ?? ""}`,
    "",
    JSON.stringify(data, null, 2)
  ].join("\n");
}

async function copyDiagnostics() {
  const data = await api("/api/diagnostics");
  await copyText(formatDiagnostics(data));
}

async function downloadApiFile(pathname, fallbackName, errorMessage) {
  const response = await fetch(pathname, { headers: UI_HEADER });
  if (!response.ok) {
    let message = t(errorMessage);
    try {
      const data = await response.json();
      if (data?.message) message = data.message;
    } catch {
      // O corpo pode não ser JSON; mantém a mensagem padrão.
    }
    throw new Error(message);
  }

  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = /filename="([^"]+)"/.exec(disposition);
  const filename = match?.[1] ?? fallbackName;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function downloadDiagnostics() {
  await downloadApiFile(
    "/api/diagnostics/export",
    "orbe-studio-diagnostics.json",
    "Não consegui baixar o relatório."
  );
  toast(t("Relatório baixado."));
}

async function downloadCatalog() {
  await downloadApiFile(
    "/api/catalog/export",
    "orbe-studio-catalog.json",
    "Não consegui baixar o catálogo."
  );
  toast(t("Catálogo baixado."));
}

function renderSettings() {
  const gateway = state.status?.gateway;
  const settings = state.settings ?? {};
  const mode = providerMode();
  const total = totalHistory();
  const providers = state.providers ?? state.status?.providers ?? {};
  const providerStatus = state.status?.provider;
  const isCloud = mode === "openai" || mode === "gemini";
  const providerKey = mode === "openai" ? "openai" : mode === "gemini" ? "gemini" : "";
  const providerInfo = providerKey ? providers[providerKey] : null;
  const ttsPrefs = ttsConfig();
  const ttsStatus = ttsStatusInfo();
  const autoBackup = autoBackupInfo();
  const tokenInfo = gatewayTokenInfo();
  const appPrefs = state.appPreferences ?? {
    autoStart: false,
    closeToTray: false,
    autoStartSupported: false
  };

  const backendCopy = mode === "ollama"
    ? t("Respostas reais do Ollama, sem sair do PC.")
    : mode === "openai"
      ? t("Respostas de um serviço compatível com OpenAI.")
      : mode === "gemini"
        ? t("Respostas do Google Gemini.")
        : t("Respostas fixas para validar o protocolo.");

  const secretProvider = providerInfo?.secretProvider ?? providerKey;
  const activePresetId = providerKey === "gemini" ? "gemini" : matchCloudPreset(providerInfo?.url);
  const keyInfo = providerKeyInfo(activePresetId);
  const secretProviderRows = (providerInfo?.secretProviders ?? []).map((entry) => `
    <div class="provider-key-row">
      <span>${esc(secretProviderLabel(entry.id))}</span>
      <span class="badge ${entry.configured ? "success" : ""}">${entry.configured ? t("Configurada") : t("Não configurada")}</span>
      ${entry.fromEnvironment ? `<span class="badge accent">${t("Ambiente")}</span>` : ""}
      ${entry.configured && !entry.fromEnvironment
        ? `<button class="btn subtle small" type="button" data-action="remove-provider-key" data-provider="${esc(entry.id)}">${t("Remover")}</button>`
        : ""}
    </div>`).join("");

  const cloudCard = isCloud ? `
    <div class="card span-2">
      <div class="card-head">
        <div>
          <h2>${t("Provedores de nuvem")}</h2>
          <p>${t("Avançado (opcional). O Ollama continua sendo o recomendado.")}</p>
        </div>
        <span class="badge ${providerInfo?.configured ? "success" : "warn"}">${providerInfo?.configured ? t("Chave configurada") : t("Chave não configurada")}</span>
      </div>
      <div class="hint-box mb-20">
        <strong>${t("Privacidade e custo:")}</strong> ${t("As respostas saem deste PC e podem custar dinheiro. Use uma chave com limite de gastos e leia a política de privacidade do provedor.")}
        ${t("A chave fica só neste computador, em um arquivo separado, e nunca volta para a interface.")}
        <br>${t("OpenRouter, Groq e Gemini têm modelos gratuitos; os limites e a disponibilidade podem mudar.")}
      </div>
      <form data-form="provider" data-provider="${providerKey}" class="stack">
        ${providerKey === "openai" ? `
          <label class="field">
            <span>${t("Provedor predefinido")}</span>
            <select name="preset" data-change="cloud-preset">${cloudPresetOptions(providerInfo)}</select>
            <small class="hint">${t("Atalhos preenchem endereço e modelo; você pode editar depois. Confira o modelo atual no painel do provedor.")}</small>
          </label>
          ${freeModelField(activePresetId, providerInfo?.model)}` : freeModelField("gemini", providerInfo?.model)}
        <div class="field-row">
          <label class="field">
            <span>${t("Endereço base")}</span>
            <input name="url" value="${esc(providerInfo?.url || "")}" placeholder="${esc(providerInfo?.defaultUrl || "")}" spellcheck="false">
          </label>
          <label class="field">
            <span>${t("Modelo do provedor")}</span>
            <input name="model" value="${esc(providerInfo?.model || "")}" placeholder="${esc(providerInfo?.defaultModel || "")}" spellcheck="false">
          </label>
        </div>
        <label class="field">
          <span>${t("Chave da API")} · ${esc(secretProviderLabel(secretProvider))}</span>
          <input type="password" name="key" autocomplete="off" spellcheck="false" placeholder="${providerInfo?.configured ? t("Chave configurada. Deixe em branco para manter.") : t("Cole a chave aqui")}">
          <small class="hint">${providerKey === "gemini" ? t("Obrigatória para o Gemini.") : t("Opcional para servidores locais sem autenticação.")} ${t("A chave é salva separadamente para cada provedor. Trocar o endereço não reutiliza a chave de outro serviço.")} <a data-provider-key-link href="${esc(keyInfo.url)}" target="_blank" rel="noopener" style="${keyInfo.url ? "" : "display:none"}">${esc(keyInfo.label)}</a></small>
        </label>
        <div class="hero-actions">
          <button class="btn primary" type="submit">${t("Salvar provedor")}</button>
          <button class="btn ghost" type="button" data-action="test-provider" data-provider="${providerKey}">${t("Testar conexão")}</button>
        </div>
        <details class="advanced">
          <summary>${t("Chaves por provedor")}</summary>
          <div class="provider-key-list">${secretProviderRows}</div>
        </details>
      </form>
      <div class="kv mt-20"><span>${t("Modelos encontrados")}</span><span>${providerStatus?.online ? countText(providerStatus.modelCount, "modelo", "modelos") : t("offline")}</span></div>
      ${providerStatus?.error ? `<p class="card-note">${esc(providerStatus.error)}</p>` : ""}
    </div>` : "";

  return `
    ${pageHead(t("Preferências"), t("Configurações"), t("Backend, modelo padrão, conexão e dados locais."))}
    <div class="settings-grid">
      <div class="card">
        <div class="card-head">
          <div>
            <h2>${t("Backend de IA")}</h2>
            <p>${backendCopy}</p>
          </div>
          <span class="badge ${mode === "mock" ? "warn" : "accent"}">${mode === "mock" ? t("Teste") : esc(modeLabel())}</span>
        </div>
        <div class="segmented provider-segmented" role="group" aria-label="${t("Backend de IA")}">
          <button class="${mode === "mock" ? "active" : ""}" data-action="switch-backend" data-mode="mock">${t("Modo teste")}</button>
          <button class="${mode === "ollama" ? "active" : ""}" data-action="switch-backend" data-mode="ollama">Ollama</button>
          <button class="${mode === "openai" ? "active" : ""}" data-action="switch-backend" data-mode="openai">${t("OpenAI-compatível")}</button>
          <button class="${mode === "gemini" ? "active" : ""}" data-action="switch-backend" data-mode="gemini">Gemini</button>
        </div>
        <p class="card-note">${mode === "ollama"
          ? t("O Ollama continua sendo o recomendado para uso offline e sem custo.")
          : isCloud
            ? t("A nuvem é opcional: as respostas saem deste PC e podem custar dinheiro.")
            : t("O modo teste não usa IA: serve para conferir conexão, comandos e interface sem baixar nada.")}</p>
        <div class="mt-20">
          <div class="kv"><span>${t("Provedor ativo")}</span><strong>${esc(modeLabel())}</strong></div>
          <div class="kv"><span>${t("Modelo")}</span><code>${esc(currentModelLabel())}</code></div>
          <div class="kv"><span>${t("Privacidade")}</span><span>${isCloud ? t("Respostas enviadas ao provedor") : t("Somente neste PC")}</span></div>
          <div class="kv"><span>${t("Status")}</span><span class="badge ${providerStatus?.online ? "success" : "warn"}">${mode === "mock" ? t("Sem modelo") : providerStatus?.online ? t("online") : t("offline")}</span></div>
        </div>
      </div>
      ${cloudCard}

      <div class="card">
        <div class="card-head">
          <div>
            <h2>${t("Assistente de configuração")}</h2>
            <p>${t("Detecta o Ollama, testa a voz e mostra como conectar o addon.")}</p>
          </div>
          <span class="badge accent">${t("Primeiro uso")}</span>
        </div>
        <p class="card-note">${t("Você pode refazer este passo a passo quando quiser; nada é alterado sem sua confirmação.")}</p>
        <button class="btn ghost" data-action="open-wizard">${icon.spark} ${t("Refazer configuração")}</button>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h2>${t("Preferências")}</h2>
            <p>${t("Ponto de partida para perfis novos.")}</p>
          </div>
        </div>
        <form data-form="settings" class="stack">
          <div class="field">
            <span>${t("Modelo padrão")}</span>
            <select name="defaultModel">${modelOptions(settings.defaultModel || "", t("Automático (config.json)"))}</select>
            <small class="hint">${isCloud ? t("Vale para o Ollama; na nuvem o modelo é definido acima.") : t("Agentes com modelo próprio continuam usando o deles.")}</small>
          </div>
          <div class="field">
            <span>${t("Preset inicial")}</span>
            <select name="defaultPreset">${presetOptions(settings.defaultPreset || "balanced")}</select>
            <small class="hint">${t("Não altera agentes já configurados.")}</small>
          </div>
          <div class="field-row">
            <div class="field">
              <span>${t("Interface")}</span>
              <select name="language">${languageOptions(settings.language || "auto")}</select>
              <small class="hint">${t("Segue o idioma do sistema; usa inglês se não houver tradução.")}</small>
            </div>
            <div class="field">
              <span>${t("Tema")}</span>
              <select name="theme">
                <option value="dark" ${settings.theme !== "light" ? "selected" : ""}>${t("Escuro")}</option>
                <option value="light" ${settings.theme === "light" ? "selected" : ""}>${t("Claro")}</option>
              </select>
            </div>
          </div>
          <label class="check-row">
            <input type="checkbox" name="autoBackupEnabled" ${settings.autoBackupEnabled !== false ? "checked" : ""}>
            <span>${t("Backup automático")}</span>
          </label>
          <label class="check-row">
            <input type="checkbox" name="autoUpdate" ${settings.autoUpdate !== false ? "checked" : ""}>
            <span>${t("Atualizações automáticas")}</span>
          </label>
          <p class="card-note">${t("Verifica e baixa novas versões em segundo plano. A instalação só acontece quando você confirmar.")}</p>
          <div class="field-row">
            <div class="field">
              <span>${t("Frequência")}</span>
              <select name="autoBackupHours">
                <option value="12" ${Number(settings.autoBackupHours) === 12 ? "selected" : ""}>${t("A cada 12 horas")}</option>
                <option value="24" ${Number(settings.autoBackupHours) !== 12 && Number(settings.autoBackupHours) !== 48 && Number(settings.autoBackupHours) !== 168 ? "selected" : ""}>${t("A cada 24 horas")}</option>
                <option value="48" ${Number(settings.autoBackupHours) === 48 ? "selected" : ""}>${t("A cada 48 horas")}</option>
                <option value="168" ${Number(settings.autoBackupHours) === 168 ? "selected" : ""}>${t("A cada 7 dias")}</option>
              </select>
            </div>
            <div class="field">
              <span>${t("Cópias mantidas")}</span>
              <select name="autoBackupKeep">
                <option value="3" ${Number(settings.autoBackupKeep) === 3 ? "selected" : ""}>${t("3 cópias")}</option>
                <option value="7" ${Number(settings.autoBackupKeep) !== 3 && Number(settings.autoBackupKeep) !== 14 && Number(settings.autoBackupKeep) !== 30 ? "selected" : ""}>${t("7 cópias")}</option>
                <option value="14" ${Number(settings.autoBackupKeep) === 14 ? "selected" : ""}>${t("14 cópias")}</option>
                <option value="30" ${Number(settings.autoBackupKeep) === 30 ? "selected" : ""}>${t("30 cópias")}</option>
              </select>
            </div>
          </div>
          <p class="card-note">${t("Cópias locais em {directory}. Chaves de API não entram.", { directory: autoBackup.directory || "backups" })}</p>
          <button class="btn primary" type="submit">${t("Salvar preferências")}</button>
        </form>
      </div>

      <div class="card span-2">
        <div class="card-head">
          <div>
            <h2>${t("Voz local (TTS)")}</h2>
            <p>${t("Fala no jogo com a voz do Windows, offline e sem custo.")}</p>
          </div>
          <span class="badge ${ttsStatus.tone}">${ttsStatus.label}</span>
        </div>
        <form data-form="tts" class="stack">
          <label class="check-row">
            <input type="checkbox" name="ttsEnabled" ${ttsPrefs.enabled ? "checked" : ""}>
            <span>${t("Ativar voz no jogo")}</span>
          </label>
          <div class="field-row">
            <label class="field">
              <span>${t("Mecanismo")}</span>
              <select name="ttsEngine">${ttsEngineOptions(ttsPrefs.engine)}</select>
            </label>
            <label class="field">
              <span>${t("Voz")}</span>
              <select name="ttsVoice">${ttsVoiceOptions(ttsPrefs.voice)}</select>
            </label>
          </div>
          <p class="card-note">${ttsStatus.note}</p>
          <p class="card-note">${t("O Windows SAPI é local e offline. O Piper é opcional e usa um executável e uma voz próprios.")}</p>
          <p class="card-note">${t("O teste salva a voz escolhida.")}</p>
          <div class="hero-actions">
            <button class="btn primary" type="submit">${t("Salvar voz")}</button>
            <button class="btn ghost" type="button" data-action="test-tts">${t("Testar voz")}</button>
          </div>
        </form>
      </div>

      <div class="card span-2">
        <div class="card-head">
          <div>
            <h2>${t("Backup e restauração")}</h2>
            <p>${t("Perfis, histórico, configurações e pacotes em um arquivo JSON.")}</p>
          </div>
          <span class="badge accent">JSON</span>
        </div>
        <p class="card-note">${t("O backup inclui perfis, histórico, configurações e pacotes. Chaves de API não entram no arquivo.")}</p>
        <p class="card-note">${t("A restauração pode ser total ou por seção, com prévia antes de aplicar. Um backup de segurança é criado antes.")}</p>
        <div class="kv"><span>${t("Backup automático")}</span><span class="badge ${autoBackup.enabled ? "success" : "warn"}">${autoBackup.label}</span></div>
        <div class="kv"><span>${t("Último backup")}</span><span>${esc(autoBackup.last || t("Nenhum ainda"))}</span></div>
        <div class="kv"><span>${t("Backups guardados")}</span><span>${formatNumber(autoBackup.count)}</span></div>
        <p class="card-note">${esc(autoBackup.note)}</p>
        <div class="hero-actions">
          <button class="btn ghost" data-action="backup-now">${icon.download} ${t("Fazer backup agora")}</button>
          <button class="btn ghost" data-action="download-backup">${icon.download} ${t("Baixar backup")}</button>
          <button class="btn subtle" data-action="open-restore">${icon.upload} ${t("Restaurar backup")}</button>
          <button class="btn ghost" data-action="open-backup-folder">${icon.box} ${t("Abrir pasta de backups")}</button>
        </div>
      </div>

      <div class="card span-2">
        <div class="card-head">
          <div>
            <h2>${t("Logs e suporte")}</h2>
            <p>${t("Ferramentas para diagnosticar problemas sem sair do PC.")}</p>
          </div>
          <span class="badge accent">${t("Atualização")}</span>
        </div>
        <div class="kv"><span>${t("Versão")}</span><code>${esc(gateway?.version ?? "1.0.0")}</code></div>
        <div id="updater-status-slot">${updaterStatusHtml()}</div>
        ${updateResultHtml()}
        <p class="card-note">${t("O pacote inclui versão, estado do cliente, diagnóstico redigido e logs recentes. Chaves e caminhos são removidos.")}</p>
        <div class="hero-actions">
          <button class="btn ghost" data-action="check-update" ${state.updateBusy ? "disabled" : ""}>${icon.download} ${state.updateBusy ? t("Verificando...") : t("Verificar no GitHub")}</button>
          <button class="btn ghost" data-action="open-logs">${icon.history} ${t("Ver logs")}</button>
          <button class="btn ghost" data-action="download-support">${icon.download} ${t("Baixar pacote de suporte")}</button>
        </div>
        <p class="card-note">${t("O relatório inclui versão, modo, contagens e logs recentes. Caminhos e chaves são redigidos.")}</p>
        <div class="hero-actions">
          <button class="btn ghost" data-action="copy-diagnostics">${icon.copy} ${t("Copiar relatório")}</button>
          <button class="btn ghost" data-action="download-diagnostics">${icon.download} ${t("Baixar relatório")}</button>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h2>${t("Aviso 18+")}</h2>
            <p>${t("Posicionamento e termos de uso.")}</p>
          </div>
          <span class="badge ${ageNoticeAccepted() ? "success" : "warn"}">${ageNoticeAccepted() ? t("Aceito") : t("Pendente")}</span>
        </div>
        <p class="card-note">${settings.ageNoticeAcceptedAt
          ? t("Aceito em {date}.", { date: formatDateTime(settings.ageNoticeAcceptedAt) })
          : t("O aviso 18+ precisa ser aceito para usar o aplicativo.")}</p>
        <button class="btn ghost" data-action="review-age">${t("Rever aviso")}</button>
      </div>

      <div class="card span-2">
        <div class="card-head">
          <div>
            <h2>${t("Conexão com o jogo")}</h2>
            <p>${t("Estes valores vêm do gateway em execução.")}</p>
          </div>
          <span class="badge success">${icon.check} ${t("No ar")}</span>
        </div>
        <div class="kv"><span>${t("Endereço para o JennyAI")}</span><code>${esc(baseUrl())}</code></div>
        <div class="kv"><span>${t("Host")}</span><code>${esc(gateway?.host ?? "127.0.0.1")}</code></div>
        <div class="kv"><span>${t("Porta")}</span><code>${esc(String(gateway?.port ?? 4316))}</code></div>
        <div class="kv"><span>${t("Token")}</span><span>${gateway?.tokenConfigured ? t("Configurado") : t("Não configurado")}</span></div>
        <div class="kv"><span>${t("Pasta de dados")}</span><code title="${esc(state.status?.dataDir ?? "")}">${esc(state.status?.dataDir ?? "data")}</code></div>
        <div class="kv"><span>${t("Versão")}</span><code>${esc(gateway?.version ?? "1.0.0")}</code></div>
        <div class="hero-actions">
          <button class="btn ghost small" data-action="copy" data-copy="${esc(baseUrl())}">${icon.copy} ${t("Copiar endereço")}</button>
          <button class="btn subtle small" data-action="open-data-dir">${t("Abrir pasta de dados")}</button>
        </div>
      </div>

      <div class="card span-2">
        <div class="card-head">
          <div>
            <h2>${t("Segurança do gateway")}</h2>
            <p>${t("Token local e validação de origem.")}</p>
          </div>
          <span class="badge ${tokenInfo.configured ? "success" : "warn"}">${tokenInfo.configured ? t("Token ativo") : t("Sem token")}</span>
        </div>
        <div class="kv"><span>${t("Host/Origin")}</span><span class="badge success">${t("Protegido")}</span></div>
        <div class="kv"><span>${t("Token")}</span><span>${tokenInfo.configured
          ? (tokenInfo.source === "config" ? t("Definido no config.json") : t("Configurado"))
          : t("Não configurado")}</span></div>
        ${tokenInfo.configured ? `
          <div class="base-url mt-14">
            <code>${esc(tokenInfo.token)}</code>
            <button class="icon-btn" data-action="copy" data-copy="${esc(tokenInfo.token)}" title="${t("Copiar token")}" aria-label="${t("Copiar token")}">${icon.copy}</button>
          </div>
          <p class="card-note">${t("O token é local e fica em {path}.", { path: gatewayTokenPath() })}</p>` : ""}
        <p class="card-note">${t("O token é criado apenas em instalações novas. Instalações antigas continuam sem token para não quebrar o addon; gere um token aqui e atualize o gameKey.")}</p>
        ${tokenInfo.source === "config"
          ? `<p class="card-note">${t("O token vem de config.json ou GATEWAY_TOKEN e não pode ser alterado pela interface.")}</p>`
          : `<div class="hero-actions">
              <button class="btn ${tokenInfo.configured ? "ghost" : "primary"}" data-action="generate-gateway-token">${icon.refresh} ${tokenInfo.configured ? t("Gerar novo token") : t("Gerar token")}</button>
              ${tokenInfo.configured ? `<button class="btn danger" data-action="remove-gateway-token">${icon.trash} ${t("Remover token")}</button>` : ""}
            </div>`}
      </div>

      <div class="card span-2">
        <div class="card-head">
          <div>
            <h2>${t("Bandeja e inicialização")}</h2>
            <p>${t("Mantenha o gateway ativo e abra o app com o Windows.")}</p>
          </div>
        </div>
        ${window.orbe?.isElectron ? `
          <label class="check-row">
            <input type="checkbox" data-change="app-preference" data-preference="closeToTray" ${appPrefs.closeToTray ? "checked" : ""}>
            <span>${t("Fechar para a bandeja")}</span>
          </label>
          <p class="card-note">${t("A janela some, mas o gateway continua rodando para o jogo. Use o ícone da bandeja para abrir ou sair.")}</p>
          <label class="check-row">
            <input type="checkbox" data-change="app-preference" data-preference="autoStart" ${appPrefs.autoStart ? "checked" : ""} ${appPrefs.autoStartSupported ? "" : "disabled"}>
            <span>${t("Iniciar com o Windows")}</span>
          </label>
          <p class="card-note">${appPrefs.autoStartSupported
            ? t("Abre minimizado na bandeja e sobe o gateway junto com o Windows.")
            : t("Disponível apenas na versão instalada ou portátil, não no modo de desenvolvimento.")}</p>
        ` : `<p class="card-note">${t("A bandeja e a inicialização automática só existem no aplicativo desktop.")}</p>`}
      </div>

      <div class="card danger-zone">
        <div class="card-head">
          <div>
            <h2>${t("Histórico local")}</h2>
            <p>${t("{messages} em {profiles}.", { messages: countText(total, "mensagem", "mensagens"), profiles: countText(state.profiles.length, "perfil", "perfis") })}</p>
          </div>
          <span class="badge danger">${t("Privado")}</span>
        </div>
        <p class="card-note">${t("Apagar o histórico não mexe no jogo, nos mundos ou nas configurações do JennyAI. As personagens apenas esquecem as conversas anteriores.")}</p>
        <button class="btn danger" data-action="clear-all-history">${icon.trash} ${t("Apagar todo o histórico")}</button>
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h2>${t("Sobre")}</h2>
            <p>${t("Orbe Studio v{version}", { version: gateway?.version ?? "1.0.0" })}</p>
          </div>
          <div class="brand-mark" aria-hidden="true"><span>O</span></div>
        </div>
        <p class="card-note">${t("Estúdio independente para usar o JennyAI com modelos locais. Não é afiliado ao Player2, ao Pleasure Horizons ou aos seus criadores. Nenhum código, voz ou dado desses projetos é redistribuído.")}</p>
        <div class="kv"><span>${t("Licença do addon")}</span><span>MIT</span></div>
        <div class="kv"><span>${t("Voz")}</span><span>${state.tts?.available ? esc(state.tts.voice) : t("Não configurada")}</span></div>
        <div class="kv"><span>${t("Privacidade")}</span><span>${t("Local por padrão")}</span></div>
        <div class="kv"><span>${t("Público")}</span><span>${t("Adultos (18+)")}</span></div>
      </div>
    </div>`;
}

/* ------------------------------- Modal ------------------------------- */

function openModal({ title, subtitle = "", iconHtml = "", body = "", footer = "", wide = false, dismissible = true }) {
  const modal = $("#modal");
  modal.classList.toggle("wide", wide);
  modal.classList.toggle("locked", !dismissible);
  modal.innerHTML = `
    <div class="modal-card" role="document">
      <header class="modal-head">
        ${iconHtml ? `<div class="model-icon">${iconHtml}</div>` : ""}
        <div class="modal-head-copy">
          <h2>${esc(title)}</h2>
          ${subtitle ? `<p>${esc(subtitle)}</p>` : ""}
        </div>
        ${dismissible ? `<button class="icon-btn" data-action="close-modal" aria-label="${t("Fechar")}">${icon.close}</button>` : ""}
      </header>
      <div class="modal-body" id="modal-body">${body}</div>
      ${footer ? `<footer class="modal-footer">${footer}</footer>` : ""}
    </div>`;
  if (!modal.open) modal.showModal();
  modal.querySelector(".modal-card")?.setAttribute("tabindex", "-1");
  window.requestAnimationFrame(() => {
    const field = modal.querySelector("select, input:not([type='radio']), textarea");
    (field ?? modal.querySelector(".modal-card"))?.focus();
  });
}

function closeModal({ force = false } = {}) {
  if (state.ageGateOpen && !force) return;
  const modal = $("#modal");
  modal?.classList.remove("wide", "locked");
  if (modal?.open) modal.close();
  state.ageGateOpen = false;
  state.packDraft = null;
  state.packImport = null;
  state.applyPack = null;
  state.restoreSource = null;
  state.restorePreview = null;
  state.restoreBusy = false;
}

function openConfirm({
  title,
  message,
  confirmLabel,
  onConfirm,
  subtitle = t("Esta ação não pode ser desfeita."),
  confirmTone = "danger",
  iconHtml = icon.trash
}) {
  confirmAction = onConfirm;
  openModal({
    title,
    subtitle,
    iconHtml,
    body: `<p class="modal-text">${esc(message)}</p>`,
    footer: `
      <button class="btn ghost" data-action="close-modal">${t("Cancelar")}</button>
      <button class="btn ${esc(confirmTone)}" data-action="confirm">${esc(confirmLabel)}</button>`
  });
}

function openAgentModal(profileId) {
  const profile = profileById(profileId);
  if (!profile) return;
  const presets = state.presets.map((preset) => {
    const meta = presetMeta(preset.id);
    return `
      <label class="preset-option">
        <input type="radio" name="preset" value="${esc(preset.id)}" ${preset.id === profile.preset ? "checked" : ""}>
        <span class="preset-option-head">
          <strong>${esc(t(preset.name))}</strong>
          <span class="badge ${meta.tone}">${esc(meta.badge)}</span>
        </span>
        <span>${esc(t(preset.tagline))}</span>
      </label>`;
  }).join("");

  const preset = presetById(profile.preset);
  const options = preset?.options ?? {};
  const advanced = OVERRIDE_FIELDS.map((field) => {
    const value = profile.overrides?.[field.key] ?? "";
    return `
      <label class="field">
        <span>${esc(t(field.label))}</span>
        <input type="number" name="${field.key}" min="${field.min}" max="${field.max}" step="${field.step}" value="${value}" placeholder="${esc(options[field.key] ?? "")}">
        <small class="hint" data-hint="${esc(field.key)}">${esc(t(field.hint))}${options[field.key] !== undefined ? ` · ${t("padrão {value}", { value: options[field.key] })}` : ""}</small>
      </label>`;
  }).join("");

  openModal({
    title: t("Configurar {name}", { name: profile.name }),
    subtitle: t("Modelo e potência só para esta personagem."),
    iconHtml: icon.sliders,
    body: `
      <form id="agent-form" data-form="agent" data-profile="${esc(profile.id)}" class="stack">
        <div class="field">
          <span>${t("Modelo")}</span>
          <select name="model">${modelOptions(profile.model)}</select>
          <small class="hint">${isCloudMode() ? t("Na nuvem, o modelo é definido em Configurações e vale para todas as personagens.") : state.models?.online ? t("Modelos instalados no Ollama.") : t("O Ollama está offline; a lista pode estar incompleta.")}</small>
        </div>
        <div>
          <h3>${t("Potência")}</h3>
          <div class="field-row-3">${presets}</div>
        </div>
        <details class="advanced">
          <summary>${t("Ajustes avançados")}</summary>
          <div class="advanced-grid">${advanced}</div>
          <small class="hint">${t("Deixe em branco para usar o valor do preset.")}</small>
        </details>
        <div class="memory-box">
          <div class="memory-head">
            <h3>${t("Memória da conversa")}</h3>
            <span class="badge">${countText(profile.memory?.turns ?? 0, "fala resumida", "falas resumidas")}</span>
          </div>
          <p class="card-note">${t("As falas antigas são resumidas localmente para manter a continuidade, sem enviar nada a outro serviço.")}</p>
          ${profile.memory?.summary
            ? `<pre class="memory-summary">${esc(profile.memory.summary)}</pre>
               <button class="btn subtle small" type="button" data-action="clear-memory" data-profile="${esc(profile.id)}">${icon.trash} ${t("Limpar memória")}</button>`
            : `<p class="card-note">${t("Ainda não há falas antigas resumidas.")}</p>`}
        </div>
      </form>`,
    footer: `
      ${profile.appliedPack ? `<button class="btn subtle" data-action="revert-pack" data-profile="${esc(profile.id)}">${icon.undo} ${t("Reverter pacote")}</button>` : ""}
      <button class="btn ghost" data-action="close-modal">${t("Cancelar")}</button>
      <button class="btn primary" type="submit" form="agent-form">${t("Salvar agente")}</button>`
  });
}

async function openHistoryModal(profileId) {
  const profile = profileById(profileId);
  if (!profile) return;
  openModal({
    title: t("Histórico de {name}", { name: profile.name }),
    subtitle: t("Conversas salvas neste computador."),
    iconHtml: icon.history,
    body: `<div class="loading-state" style="min-height:140px"><div class="loading-orb"></div><p>${t("Carregando...")}</p></div>`,
    footer: `
      <button class="btn danger" data-action="clear-history" data-profile="${esc(profile.id)}">${icon.trash} ${t("Limpar histórico")}</button>
      <button class="btn ghost" data-action="close-modal">${t("Fechar")}</button>`
  });

  try {
    const data = await api(`/api/profiles/${encodeURIComponent(profile.id)}/history`);
    const messages = (data.messages ?? []).map(normalizeHistoryEntry);
    const body = $("#modal-body");
    if (!body) return;
    body.innerHTML = messages.length === 0
      ? `<div class="empty-state"><strong>${t("Nenhuma conversa ainda")}</strong><p>${t("Abra a aba Conversa para testar esta personagem.")}</p></div>`
      : `<div class="history-list">${messages.map((entry) => `
          <div class="history-entry">
            <div class="history-entry-head">
              <span class="badge ${entry.role === "assistant" ? "accent" : ""}">${entry.role === "assistant" ? esc(profile.name) : t("Você")}</span>
              <span class="history-time">${esc(formatTime(entry.at))}</span>
            </div>
            <p>${esc(entry.content)}</p>
          </div>`).join("")}</div>`;
  } catch (error) {
    const body = $("#modal-body");
    if (body) body.innerHTML = `<div class="hint-box">${t("Não consegui carregar o histórico: {error}", { error: error.message })}</div>`;
  }
}

function openAssignModelModal(modelName) {
  const options = state.profiles.map((profile) => (
    `<option value="${esc(profile.id)}">${esc(profile.name)}${profile.model ? ` — ${esc(profile.model)}` : ""}</option>`
  )).join("");

  openModal({
    title: t("Atribuir modelo"),
    subtitle: t("Usar {model} em uma personagem.", { model: modelName }),
    iconHtml: icon.cpu,
    body: `
      <form id="assign-form" data-form="assign-model" data-model="${esc(modelName)}" class="stack">
        <div class="field">
          <span>${t("Agente")}</span>
          <select name="profileId">${options}</select>
        </div>
        <div class="base-url"><code>${esc(modelName)}</code></div>
        <p class="card-note">${t("O agente passa a usar este modelo. O modelo padrão do painel não muda.")}</p>
      </form>`,
    footer: `
      <button class="btn ghost" data-action="close-modal">${t("Cancelar")}</button>
      <button class="btn primary" type="submit" form="assign-form">${t("Atribuir")}</button>`
  });
}

/* ------------------------------- Ações ------------------------------- */

function readOverrides(form) {
  const overrides = {};
  for (const field of OVERRIDE_FIELDS) {
    const input = form.elements.namedItem(field.key);
    if (!(input instanceof HTMLInputElement)) continue;
    const raw = input.value.trim();
    if (raw === "") continue;
    const value = Number(raw);
    if (Number.isFinite(value)) overrides[field.key] = value;
  }
  return overrides;
}

/** Mantém os placeholders e as dicas alinhados ao preset selecionado. */
function syncPresetPlaceholders(form) {
  const presetId = form.querySelector('input[name="preset"]:checked')?.value;
  const preset = presetById(presetId);
  if (!preset) return;
  const options = preset.options ?? {};

  for (const field of OVERRIDE_FIELDS) {
    const input = form.elements.namedItem(field.key);
    if (!(input instanceof HTMLInputElement)) continue;
    const value = options[field.key];
    input.placeholder = value === undefined ? "" : String(value);
    const hint = form.querySelector(`[data-hint="${field.key}"]`);
    if (hint) {
      hint.textContent = `${t(field.hint)}${value === undefined ? "" : ` · ${t("padrão {value}", { value })}`}`;
    }
  }
}

function updateProfileInState(profile) {
  const index = state.profiles.findIndex((item) => item.id === profile.id);
  if (index >= 0) state.profiles[index] = { ...state.profiles[index], ...profile };
  else state.profiles.push(profile);
}

async function saveAgent(form) {
  const profileId = form.dataset.profile;
  const data = new FormData(form);
  const preset = data.get("preset");
  const model = String(data.get("model") ?? "");
  const overrides = readOverrides(form);

  const updated = await api(`/api/profiles/${encodeURIComponent(profileId)}`, {
    method: "PUT",
    body: { model, preset, overrides }
  });
  updateProfileInState(updated);
  closeModal();
  render();
  toast(t("{name} atualizada.", { name: updated.name }));
}

async function savePower(form) {
  const profileId = form.dataset.profile;
  const preset = form.querySelector('input[name="preset"]:checked')?.value;
  if (!preset) throw new Error(t("Escolha um preset de potência."));
  const overrides = readOverrides(form);
  const updated = await api(`/api/profiles/${encodeURIComponent(profileId)}`, {
    method: "PUT",
    body: { preset, overrides }
  });
  updateProfileInState(updated);
  render();
  toast(t("Potência de {name} salva.", { name: updated.name }));
}

async function saveSettings(form) {
  const data = new FormData(form);
  const result = await api("/api/settings", {
    method: "PUT",
    body: {
      defaultModel: String(data.get("defaultModel") ?? ""),
      defaultPreset: String(data.get("defaultPreset") ?? ""),
      theme: String(data.get("theme") ?? state.settings?.theme ?? "dark"),
      language: String(data.get("language") ?? state.settings?.language ?? "auto"),
      autoUpdate: data.get("autoUpdate") === "on",
      autoBackupEnabled: data.get("autoBackupEnabled") === "on",
      autoBackupHours: Number(data.get("autoBackupHours") ?? 24),
      autoBackupKeep: Number(data.get("autoBackupKeep") ?? 7)
    }
  });
  state.settings = result.settings;
  if (state.status?.settings) state.status.settings = result.settings;
  try {
    const snapshot = await window.orbe?.updater?.setEnabled?.(result.settings.autoUpdate !== false);
    if (snapshot?.supported !== undefined) state.updater = snapshot;
  } catch {
    // Fora do Electron o updater não existe; a preferência continua salva.
  }
  if (state.status) {
    state.status.autoBackup = await api("/api/backup/auto").catch(() => state.status.autoBackup);
  }
  setLanguage(result.settings.language);
  applyTheme(result.settings.theme);
  applyStaticTranslations();
  render();
  toast(t("Preferências salvas."));
}

async function saveTts(form, { silent = false } = {}) {
  const data = new FormData(form);
  const result = await api("/api/settings", {
    method: "PUT",
    body: {
      ttsEnabled: data.get("ttsEnabled") === "on",
      ttsEngine: String(data.get("ttsEngine") ?? "auto"),
      ttsVoice: String(data.get("ttsVoice") ?? "")
    }
  });
  state.settings = result.settings;
  if (state.status?.settings) state.status.settings = result.settings;
  await refreshTtsStatus();
  render();
  if (!silent) toast(t("Voz salva."));
}

function playTtsPreview(audio) {
  if (!audio) return;
  try {
    if (previewAudio) previewAudio.pause();
    previewAudio = new Audio(audio);
    previewAudio.play().catch(() => {
      toast(t("O navegador bloqueou o áudio. Clique em Testar voz de novo."), true);
    });
  } catch {
    toast(t("O navegador bloqueou o áudio. Clique em Testar voz de novo."), true);
  }
}

async function testTts(button) {
  const form = button.closest("form[data-form='tts']");
  if (!form) return;
  const enabled = form.elements.namedItem("ttsEnabled");
  if (enabled instanceof HTMLInputElement && !enabled.checked) {
    toast(t("Ative a voz para testar."), true);
    return;
  }

  await saveTts(form, { silent: true });
  const voice = String(new FormData(form).get("ttsVoice") ?? "");
  button.disabled = true;
  try {
    const result = await api("/api/tts/test", { method: "POST", body: { voice } });
    playTtsPreview(result.audio);
    toast(t("Reproduzindo a voz local."));
  } finally {
    button.disabled = false;
  }
}

async function saveProviderForm(form, { silent = false } = {}) {
  const provider = form.dataset.provider;
  if (provider !== "openai" && provider !== "gemini") return null;

  const data = new FormData(form);
  const url = String(data.get("url") ?? "").trim();
  const model = String(data.get("model") ?? "").trim();
  const key = String(data.get("key") ?? "").trim();
  const patch = provider === "openai"
    ? { openaiUrl: url, openaiModel: model }
    : { geminiUrl: url, geminiModel: model };

  const result = await api("/api/settings", { method: "PUT", body: patch });
  state.settings = result.settings;
  state.providers = result.providers;
  state.secrets = result.secrets;
  if (state.status?.settings) state.status.settings = result.settings;
  if (state.status) {
    state.status.providers = result.providers;
    state.status.secrets = result.secrets;
  }

  if (key) {
    const secretProvider = provider === "gemini"
      ? "gemini"
      : (result.providers?.openai?.secretProvider ?? "custom");
    const secretResult = await api("/api/secrets", {
      method: "PUT",
      body: { provider: secretProvider, key }
    });
    state.secrets = secretResult.configured;
    if (state.status) state.status.secrets = secretResult.configured;
  }

  const keyInput = form.elements.namedItem("key");
  if (keyInput instanceof HTMLInputElement) keyInput.value = "";
  state.models = await api("/api/models?refresh=1").catch(() => state.models);
  await refreshStatus();
  render();
  if (!silent) toast(t("Provedor salvo."));
  return result;
}

async function testProvider(provider, form) {
  if (form) await saveProviderForm(form, { silent: true });
  const result = await api("/api/providers/test", {
    method: "POST",
    body: { provider }
  });
  await refreshStatus();
  state.models = await api("/api/models?refresh=1").catch(() => state.models);
  render();
  if (result.ok) {
    toast(t("Conexão com {provider} funcionando: {count} modelos.", {
      provider: provider === "openai" ? t("OpenAI-compatível") : "Gemini",
      count: result.modelCount
    }));
  } else {
    toast(result.error || t("Não consegui conectar."), true);
  }
}

async function removeProviderKey(provider) {
  const result = await api("/api/secrets", {
    method: "PUT",
    body: { provider, key: "" }
  });
  state.secrets = result.configured;
  if (state.status) state.status.secrets = result.configured;
  await refreshStatus();
  state.models = await api("/api/models?refresh=1").catch(() => state.models);
  render();
  const stillConfigured = Boolean(result.configured[provider]);
  const label = secretProviderLabel(provider);
  toast(
    stillConfigured
      ? t("A chave de {provider} continua configurada por variável de ambiente.", { provider: label })
      : t("Chave de {provider} removida.", { provider: label }),
    stillConfigured
  );
}

async function setCloudModel(model) {
  const provider = state.status?.provider?.name;
  if (provider !== "openai" && provider !== "gemini") return;
  const body = provider === "openai" ? { openaiModel: model } : { geminiModel: model };
  const result = await api("/api/settings", { method: "PUT", body });
  state.settings = result.settings;
  state.providers = result.providers;
  state.secrets = result.secrets;
  await refreshStatus();
  state.models = await api("/api/models?refresh=1").catch(() => state.models);
  render();
  toast(t("Modelo do provedor: {model}.", { model }));
}

async function saveAssignModel(form) {
  const model = form.dataset.model;
  const profileId = String(new FormData(form).get("profileId") ?? "");
  if (!profileId) throw new Error(t("Escolha um agente."));
  const updated = await api(`/api/profiles/${encodeURIComponent(profileId)}`, {
    method: "PUT",
    body: { model }
  });
  updateProfileInState(updated);
  closeModal();
  render();
  toast(t("{name} agora usa {model}.", { name: updated.name, model }));
}

function isAbortError(error) {
  return error?.name === "AbortError" || /abort/i.test(String(error?.message ?? ""));
}

function scheduleChatRender() {
  if (chatRenderFrame) return;
  chatRenderFrame = window.requestAnimationFrame(() => {
    chatRenderFrame = 0;
    updateChatMessages();
  });
}

/**
 * Consome o NDJSON do servidor e atualiza a bolha em tempo real. O evento
 * `done` substitui o texto parcial pelo resultado final já normalizado.
 */
async function streamChatRequest(path, body, { assistant }) {
  const response = await fetch(path, {
    method: "POST",
    headers: { ...UI_HEADER, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: chatAbort?.signal
  });

  if (!response.ok) {
    const text = await response.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    throw new Error(data?.message || `Erro HTTP ${response.status}`);
  }
  if (!response.body) throw new Error(t("O servidor não enviou um stream."));

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let donePayload = null;

  const handleLine = (line) => {
    if (!line.trim()) return;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      return;
    }
    if (event.type === "delta") {
      assistant.content += String(event.text ?? "");
      assistant.streaming = true;
      scheduleChatRender();
      return;
    }
    if (event.type === "error") {
      throw new Error(event.message || t("Não consegui gerar a resposta."));
    }
    if (event.type === "done") donePayload = event;
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index;
      while ((index = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, index).replace(/\r$/, "");
        buffer = buffer.slice(index + 1);
        handleLine(line);
      }
    }
    buffer += decoder.decode();
    if (buffer) handleLine(buffer);
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // o corpo já pode ter sido encerrado pelo cancelamento
    }
  }

  if (!donePayload) throw new Error(t("O stream terminou antes da resposta final."));
  assistant.content = String(donePayload.message ?? assistant.content);
  assistant.command = Array.isArray(donePayload.command) ? donePayload.command : [];
  assistant.stats = donePayload.stats ?? null;
  assistant.at = Date.now();
  assistant.streaming = false;
  assistant.source = "test";
  if (donePayload.profile) updateProfileInState(donePayload.profile);
  return donePayload;
}

async function sendChat(form) {
  const input = $("#chat-input");
  const message = input?.value.trim() ?? "";
  if (!message || state.chatPending) return;
  if (message.length > 2000) {
    toast(t("A mensagem passou de 2000 caracteres."), true);
    return;
  }

  const profile = profileById(state.chatProfile);
  if (!profile) return;

  const cache = state.chatMessages.get(profile.id) ?? [];
  cache.push({ role: "user", content: message, at: Date.now(), source: "test" });
  const assistant = {
    role: "assistant",
    content: "",
    at: Date.now(),
    command: [],
    stats: null,
    streaming: true,
    source: "test"
  };
  cache.push(assistant);
  state.chatMessages.set(profile.id, cache);
  state.chatPending = true;
  if (input) input.value = "";
  updateChatMessages();
  setChatPendingUi(true);
  chatAbort = new AbortController();

  try {
    await streamChatRequest("/api/test-chat/stream", { profileId: profile.id, message }, { assistant });
  } catch (error) {
    const index = cache.indexOf(assistant);
    if (index >= 0) cache.splice(index, 1);
    if (isAbortError(error)) {
      toast(t("Geração interrompida."));
    } else {
      cache.push({
        role: "error",
        content: error.message || t("Não consegui gerar a resposta."),
        at: Date.now()
      });
      toast(error.message || t("Não consegui gerar a resposta."), true);
    }
  } finally {
    assistant.streaming = false;
    state.chatPending = false;
    chatAbort = null;
    updateChatMessages();
    setChatPendingUi(false);
    const activeInput = $("#chat-input");
    if (activeInput) activeInput.focus();
    state.metrics = await api("/api/metrics").catch(() => state.metrics);
  }
}

function stopChat() {
  if (!state.chatPending) return;
  chatAbort?.abort();
}

async function regenerateChat() {
  if (state.chatPending) return;
  const profile = profileById(state.chatProfile);
  if (!profile) return;
  const cache = state.chatMessages.get(profile.id) ?? [];
  const last = lastChatEntry(profile.id);
  if (!last || last.source !== "test") return;

  const assistant = {
    role: "assistant",
    content: "",
    at: Date.now(),
    command: [],
    stats: null,
    streaming: true,
    source: "test"
  };
  let previous = null;
  if (last.role === "assistant") {
    const index = cache.indexOf(last);
    if (index < 0) return;
    previous = cache[index];
    cache[index] = assistant;
  } else {
    cache.push(assistant);
  }

  state.chatPending = true;
  updateChatMessages();
  setChatPendingUi(true);
  chatAbort = new AbortController();

  try {
    await streamChatRequest("/api/test-chat/regenerate", { profileId: profile.id }, { assistant });
  } catch (error) {
    const index = cache.indexOf(assistant);
    if (index >= 0) {
      if (previous) cache[index] = previous;
      else cache.splice(index, 1);
    }
    if (isAbortError(error)) {
      toast(t("Geração interrompida."));
    } else {
      cache.push({
        role: "error",
        content: error.message || t("Não consegui gerar a resposta."),
        at: Date.now()
      });
      toast(error.message || t("Não consegui gerar a resposta."), true);
    }
  } finally {
    assistant.streaming = false;
    state.chatPending = false;
    chatAbort = null;
    updateChatMessages();
    setChatPendingUi(false);
    state.metrics = await api("/api/metrics").catch(() => state.metrics);
  }
}

function setChatPendingUi(pending) {
  const send = $("#chat-send");
  if (send) {
    send.hidden = pending;
    send.disabled = pending;
    send.textContent = pending ? t("Enviando...") : t("Enviar");
  }
  const stop = $("#chat-stop");
  if (stop) stop.hidden = !pending;
}

function updateChatMessages() {
  if (state.page !== "chat") return;
  const profile = profileById(state.chatProfile);
  const container = $("#chat-messages");
  if (!profile || !container) return;
  const stick = container.scrollHeight - container.scrollTop - container.clientHeight < 90;
  container.innerHTML = chatMessagesHtml(profile);
  if (stick || state.chatPending) container.scrollTop = container.scrollHeight;

  const headActions = $("#chat-head-actions");
  if (headActions) headActions.innerHTML = chatHeadActionsHtml(profile);

  const count = state.chatMessages.get(profile.id)?.filter((entry) => entry.role !== "error").length
    ?? profile.historyCount;
  const countEl = $("#chat-history-count");
  if (countEl) countEl.textContent = countText(count, "mensagem", "mensagens");
  const subtitle = $("#chat-head-subtitle");
  if (subtitle) subtitle.textContent = `${countText(count, "mensagem", "mensagens")} ${t("neste computador")}`;
}

function inspectorJson(value) {
  return esc(JSON.stringify(value ?? null, null, 2));
}

function inspectorHtml(data) {
  const settings = data.settings ?? {};
  const messages = Array.isArray(data.messages) ? data.messages : [];
  const tools = Array.isArray(data.tools) ? data.tools : [];
  const profile = data.profile ?? {};
  return `
    <div class="inspector-summary">
      <div class="kv"><span>${t("Personagem")}</span><strong>${esc(profile.name ?? "")}</strong></div>
      <div class="kv"><span>${t("Modo")}</span><span class="badge">${esc(data.mode ?? "")}</span></div>
      <div class="kv"><span>${t("Modelo")}</span><code>${esc(settings.model || t("Não definido"))}</code></div>
      <div class="kv"><span>${t("Potência")}</span><span>${esc(settings.preset ?? "")}</span></div>
      <div class="kv"><span>${t("Mensagens enviadas")}</span><span>${messages.length}</span></div>
      <div class="kv"><span>${t("Ferramentas")}</span><span>${tools.length}</span></div>
    </div>
    <div class="inspector-toolbar">
      <button class="btn ghost small" data-action="copy" data-copy="${esc(data.systemPrompt ?? "")}">${icon.copy} ${t("Copiar prompt")}</button>
      <button class="btn ghost small" data-action="copy" data-copy="${esc(JSON.stringify(data, null, 2))}">${icon.copy} ${t("Copiar tudo")}</button>
    </div>
    <details class="inspector-section" open>
      <summary>${t("Prompt do sistema")}</summary>
      <pre class="inspector-pre">${esc(data.systemPrompt ?? "")}</pre>
    </details>
    <details class="inspector-section" open>
      <summary>${t("Mensagens enviadas")} (${messages.length})</summary>
      <div class="inspector-messages">
        ${messages.map((message, index) => `
          <div class="inspector-message">
            <div class="inspector-message-head"><span class="badge">${esc(message.role ?? "user")}</span><span>${index + 1}</span></div>
            <pre class="inspector-pre">${esc(message.content ?? "")}</pre>
          </div>`).join("")}
      </div>
    </details>
    <details class="inspector-section">
      <summary>${t("Ferramentas disponíveis")} (${tools.length})</summary>
      <pre class="inspector-pre">${inspectorJson(tools)}</pre>
    </details>
    <details class="inspector-section">
      <summary>${t("Ajustes do modelo")}</summary>
      <pre class="inspector-pre">${inspectorJson(settings)}</pre>
    </details>`;
}

async function openInspectorModal() {
  const profile = profileById(state.chatProfile);
  if (!profile) return;
  const message = lastUserMessage(profile.id);
  openModal({
    title: t("Inspetor de prompt"),
    subtitle: t("Veja o prompt e as ferramentas que seriam enviados ao modelo."),
    iconHtml: icon.info,
    wide: true,
    body: `<div class="loading-state" style="min-height:140px"><div class="loading-orb"></div><p>${t("Montando o prompt...")}</p></div>`,
    footer: `<button class="btn ghost" data-action="close-modal">${t("Fechar")}</button>`
  });

  try {
    const data = await api("/api/test-chat/inspect", {
      method: "POST",
      body: { profileId: profile.id, message }
    });
    const body = $("#modal-body");
    if (body) body.innerHTML = inspectorHtml(data);
  } catch (error) {
    const body = $("#modal-body");
    if (body) body.innerHTML = `<p class="modal-text">${esc(error.message)}</p>`;
  }
}

function compareResultsHtml(results) {
  if (!Array.isArray(results) || results.length === 0) {
    return `<p class="modal-text">${t("Nenhum resultado.")}</p>`;
  }
  return `<div class="compare-grid">${results.map((result) => `
    <article class="compare-card ${result.ok ? "" : "error"}">
      <header>
        <strong title="${esc(result.model)}">${esc(result.model)}</strong>
        <span class="badge">${esc(String(result.elapsedMs ?? 0))} ms</span>
      </header>
      ${result.ok
        ? `<div class="compare-bubble">${esc(result.message)}</div>
           <div class="compare-meta">
             ${(result.command ?? []).map((command) => `<span class="command-chip">${esc(command?.name ?? t("comando"))}</span>`).join("")}
             ${result.stats?.outputTokens ? `<span>${esc(String(result.stats.outputTokens))} tokens</span>` : ""}
           </div>
           <button class="btn ghost small" data-action="copy" data-copy="${esc(result.message)}">${icon.copy} ${t("Copiar")}</button>`
        : `<p class="modal-text">${esc(result.error || t("Não consegui gerar a resposta."))}</p>`}
    </article>`).join("")}</div>`;
}

function openCompareModal() {
  const profile = profileById(state.chatProfile);
  if (!profile) return;
  const isOllama = providerMode() === "ollama";
  const models = [...new Set((state.models?.models ?? []).map((model) => model.name).filter(Boolean))];
  const prefill = $("#chat-input")?.value.trim() || lastUserMessage(profile.id);
  const selected = new Set();
  if (profile.model) selected.add(profile.model);
  for (const model of models) {
    if (selected.size >= 2) break;
    selected.add(model);
  }

  const body = isOllama
    ? `<form id="compare-form" data-form="compare" data-profile="${esc(profile.id)}" class="stack">
        <label class="field">
          <span>${t("Mensagem para comparar")}</span>
          <textarea name="message" rows="3" maxlength="2000" placeholder="${t("Escreva uma mensagem para os modelos...")}">${esc(prefill)}</textarea>
        </label>
        <div class="field">
          <span>${t("Modelos")}</span>
          ${models.length
            ? `<div class="compare-models">${models.map((model) => `
                <label class="compare-model">
                  <input type="checkbox" name="model" value="${esc(model)}" ${selected.has(model) ? "checked" : ""}>
                  <span>${esc(model)}</span>
                </label>`).join("")}</div>`
            : `<p class="hint">${t("Nenhum modelo instalado no Ollama. Baixe um modelo na aba Modelos.")}</p>`}
        </div>
        <p class="hint">${t("A comparação usa o mesmo prompt e histórico, mas não salva as respostas. Os modelos rodam um por vez para não sobrecarregar o PC.")}</p>
        <div id="compare-results" class="compare-results"></div>
      </form>`
    : `<p class="modal-text">${t("A comparação de modelos está disponível no modo Ollama.")}</p>`;

  openModal({
    title: t("Comparar modelos"),
    subtitle: t("A mesma conversa, modelos diferentes, lado a lado."),
    iconHtml: icon.cpu,
    wide: true,
    body,
    footer: isOllama && models.length
      ? `<button class="btn ghost" data-action="close-modal">${t("Fechar")}</button>
         <button class="btn primary" type="submit" form="compare-form" id="compare-submit">${t("Comparar")}</button>`
      : `<button class="btn ghost" data-action="close-modal">${t("Fechar")}</button>`
  });
}

async function runComparison(form) {
  const formData = new FormData(form);
  const message = String(formData.get("message") ?? "").trim();
  const models = [...form.querySelectorAll('input[name="model"]:checked')].map((input) => input.value);
  if (!message) {
    toast(t("Escreva uma mensagem para comparar."), true);
    return;
  }
  if (models.length === 0) {
    toast(t("Escolha pelo menos um modelo."), true);
    return;
  }
  if (models.length > 4) {
    toast(t("Escolha no máximo 4 modelos."), true);
    return;
  }

  const results = $("#compare-results");
  const submit = $("#compare-submit");
  if (submit) {
    submit.disabled = true;
    submit.textContent = t("Comparando...");
  }
  if (results) {
    results.innerHTML = `<div class="compare-loading"><div class="loading-orb"></div><p>${t("Gerando respostas...")}</p></div>`;
  }

  try {
    const payload = await api("/api/test-chat/compare", {
      method: "POST",
      body: { profileId: form.dataset.profile, message, models }
    });
    if (results) results.innerHTML = compareResultsHtml(payload.results ?? []);
  } catch (error) {
    if (results) results.innerHTML = `<p class="modal-text">${esc(error.message)}</p>`;
    toast(error.message, true);
  } finally {
    if (submit) {
      submit.disabled = false;
      submit.textContent = t("Comparar");
    }
  }
}

async function ensureChatHistory(profileId, force = false) {
  if (!force && state.chatMessages.has(profileId)) {
    updateChatMessages();
    return;
  }
  if (state.chatLoadingFor === profileId) return;
  state.chatLoadingFor = profileId;
  updateChatMessages();

  try {
    const data = await api(`/api/profiles/${encodeURIComponent(profileId)}/history`);
    state.chatMessages.set(profileId, (data.messages ?? []).map(normalizeHistoryEntry));
  } catch (error) {
    state.chatMessages.set(profileId, [{
      role: "error",
      content: t("Não consegui carregar o histórico: {error}", { error: error.message }),
      at: Date.now()
    }]);
  } finally {
    if (state.chatLoadingFor === profileId) state.chatLoadingFor = null;
    updateChatMessages();
  }
}

async function clearHistory(profileId) {
  await api(`/api/profiles/${encodeURIComponent(profileId)}/history`, { method: "DELETE" });
  state.chatMessages.set(profileId, []);
  const profile = profileById(profileId);
  if (profile) {
    profile.historyCount = 0;
    profile.memory = { summary: "", turns: 0, chars: 0, updatedAt: null };
  }
  render();
  toast(t("Histórico apagado."));
}

async function clearAllHistory() {
  await Promise.all(state.profiles.map((profile) => (
    api(`/api/profiles/${encodeURIComponent(profile.id)}/history`, { method: "DELETE" })
  )));
  for (const profile of state.profiles) {
    profile.historyCount = 0;
    profile.memory = { summary: "", turns: 0, chars: 0, updatedAt: null };
    state.chatMessages.set(profile.id, []);
  }
  render();
  toast(t("Todo o histórico foi apagado."));
}

async function clearMemory(profileId) {
  await api(`/api/profiles/${encodeURIComponent(profileId)}/memory`, { method: "DELETE" });
  const profile = profileById(profileId);
  if (profile) profile.memory = { summary: "", turns: 0, chars: 0, updatedAt: null };
  render();
  toast(t("Memória apagada."));
}

async function refreshMetrics() {
  state.metrics = await api("/api/metrics");
  render();
}

async function clearMetrics() {
  await api("/api/metrics", { method: "DELETE" });
  state.metrics = await api("/api/metrics").catch(() => null);
  render();
  toast(t("Métricas apagadas."));
}

async function applyRecommendation(profileId) {
  const rec = state.metrics?.recommendation;
  if (!rec) return;
  const updated = await api(`/api/profiles/${encodeURIComponent(profileId)}`, {
    method: "PUT",
    body: { preset: rec.preset, overrides: {} }
  });
  updateProfileInState(updated);
  render();
  const preset = presetById(rec.preset);
  toast(t("{name} agora usa {preset}.", { name: updated.name, preset: t(preset?.name ?? "Equilibrado") }));
}

async function switchBackend(mode) {
  if (!["mock", "ollama", "openai", "gemini"].includes(mode)) return;
  if (providerMode() === mode) return;
  const result = await api("/api/settings", { method: "PUT", body: { llmMode: mode } });
  state.settings = result.settings;
  state.providers = result.providers;
  state.secrets = result.secrets;
  if (state.status?.settings) state.status.settings = result.settings;
  if (state.status?.gateway) state.status.gateway.mode = mode;
  await refreshStatus();
  state.models = await api("/api/models?refresh=1").catch(() => state.models);
  state.library = null;
  render();
  const messages = {
    mock: t("Modo de teste ativado."),
    ollama: t("Backend Ollama ativado."),
    openai: t("Backend OpenAI-compatível ativado."),
    gemini: t("Backend Gemini ativado.")
  };
  toast(messages[mode] ?? t("Backend alterado."));
}

async function setDefaultModel(model) {
  const result = await api("/api/settings", {
    method: "PUT",
    body: { defaultModel: model }
  });
  state.settings = result.settings;
  if (state.status?.settings) state.status.settings = result.settings;
  await refreshStatus();
  render();
  toast(t("Modelo padrão: {model}.", { model }));
}

async function refreshModels({ silent = false } = {}) {
  try {
    state.models = await api("/api/models?refresh=1");
    render();
    if (!silent) {
      toast(state.models.online ? t("Lista de modelos atualizada.") : t("Não consegui atualizar a lista de modelos."), !state.models.online);
    }
  } catch (error) {
    toast(error.message, true);
  }
}

async function loadOllamaStatus({ renderPage = false } = {}) {
  try {
    state.ollama = await api("/api/ollama/status?refresh=1");
  } catch {
    // Mantém o último status conhecido; a próxima atualização tenta de novo.
  }
  if (renderPage && state.page === "models") render();
}

async function startOllama() {
  if (state.ollamaBusy) return;
  state.ollamaBusy = true;
  render();
  try {
    const result = await api("/api/ollama/start", { method: "POST" });
    toast(result.alreadyOnline ? t("O Ollama já estava aberto.") : t("Ollama iniciado."));
  } catch (error) {
    toast(error.message || t("Não consegui iniciar o Ollama."), true);
  } finally {
    state.ollamaBusy = false;
    await loadOllamaStatus();
    await refreshModels({ silent: true });
  }
}

function stopOllama() {
  openConfirm({
    title: t("Parar Ollama"),
    message: t("As conversas em andamento podem ser interrompidas. O Ollama será encerrado."),
    confirmLabel: t("Parar Ollama"),
    iconHtml: icon.stop,
    onConfirm: async () => {
      try {
        await api("/api/ollama/stop", { method: "POST" });
        toast(t("Ollama parado."));
      } catch (error) {
        toast(error.message || t("Não consegui parar o Ollama."), true);
      } finally {
        await loadOllamaStatus();
        await refreshModels({ silent: true });
      }
    }
  });
}

async function saveOllamaKeepAlive(value) {
  try {
    const result = await api("/api/settings", {
      method: "PUT",
      body: { ollamaKeepAlive: value }
    });
    state.settings = result.settings;
    if (state.status?.settings) state.status.settings = result.settings;
    toast(t("Preferência salva."));
    render();
  } catch (error) {
    toast(error.message || t("Não consegui salvar a preferência."), true);
  }
}

function pullStatusLabel(status) {
  const labels = {
    "pulling manifest": "Lendo o manifesto...",
    "downloading": "Baixando...",
    "verifying sha256 digest": "Verificando o arquivo...",
    "writing manifest": "Gravando o manifesto...",
    "removing any unused layers": "Limpando camadas antigas...",
    "success": "Download concluído."
  };
  return labels[status] ? t(labels[status]) : (status || t("Baixando..."));
}

function openPullModal(model) {
  openModal({
    title: t("Baixar {model}", { model }),
    subtitle: t("O download é feito pelo Ollama local."),
    iconHtml: icon.download,
    dismissible: false,
    body: `
      <div class="pull-progress">
        <div class="progress-track"><div class="progress-fill" style="width:0%"></div></div>
        <div class="pull-progress-meta">
          <strong data-pull-status>${t("Preparando download...")}</strong>
          <span data-pull-percent>0%</span>
        </div>
        <div class="pull-progress-bytes" data-pull-bytes></div>
      </div>`,
    footer: `<button class="btn ghost" data-action="cancel-pull">${t("Cancelar")}</button>`
  });
}

function updatePullModal() {
  const pull = state.pull;
  const body = $("#modal-body");
  if (!pull || !body) return;
  const percent = Math.min(100, Math.max(0, Number(pull.percent) || 0));
  const fill = body.querySelector(".progress-fill");
  if (fill) fill.style.width = `${percent}%`;
  const status = body.querySelector("[data-pull-status]");
  if (status) status.textContent = pull.status || t("Baixando...");
  const label = body.querySelector("[data-pull-percent]");
  if (label) label.textContent = `${Math.round(percent)}%`;
  const bytes = body.querySelector("[data-pull-bytes]");
  if (bytes) {
    bytes.textContent = pull.total
      ? `${formatBytes(pull.completed) || "0 B"} / ${formatBytes(pull.total)}`
      : "";
  }
}

async function readNdjsonStream(response, onEvent) {
  if (!response.body) throw new Error(t("O servidor não enviou um stream."));
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const handleLine = async (line) => {
    if (!line.trim()) return;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      return;
    }
    await onEvent(event);
  };
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index;
      while ((index = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, index).replace(/\r$/, "");
        buffer = buffer.slice(index + 1);
        await handleLine(line);
      }
    }
    buffer += decoder.decode();
    await handleLine(buffer);
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // O corpo já pode ter sido encerrado pelo cancelamento.
    }
  }
}

async function pullModel(model) {
  const name = String(model ?? "").trim();
  if (!name) {
    toast(t("Informe o nome do modelo."), true);
    return;
  }
  if (state.pull) {
    toast(t("Já existe um download em andamento."), true);
    return;
  }

  const controller = new AbortController();
  state.pull = {
    model: name,
    controller,
    percent: 0,
    completed: 0,
    total: 0,
    status: t("Preparando download...")
  };
  state.pullAbort = controller;
  openPullModal(name);
  updatePullModal();

  try {
    const response = await fetch("/api/ollama/pull", {
      method: "POST",
      headers: { ...UI_HEADER, "content-type": "application/json" },
      body: JSON.stringify({ model: name }),
      signal: controller.signal
    });
    if (!response.ok) {
      const text = await response.text();
      let data = null;
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
      throw new Error(data?.message || `Erro HTTP ${response.status}`);
    }
    await readNdjsonStream(response, (event) => {
      if (event.type === "progress") {
        state.pull.status = pullStatusLabel(event.status);
        state.pull.percent = Number(event.percent) || 0;
        state.pull.completed = Number(event.completed) || 0;
        state.pull.total = Number(event.total) || 0;
        updatePullModal();
        return;
      }
      if (event.type === "done") {
        state.pull.percent = 100;
        state.pull.status = t("Download concluído.");
        updatePullModal();
        return;
      }
      if (event.type === "cancelled") {
        const error = new Error(t("Download cancelado."));
        error.name = "AbortError";
        throw error;
      }
      if (event.type === "error") {
        throw new Error(event.message || t("Não consegui baixar o modelo."));
      }
    });
    toast(t("Download concluído."));
    closeModal({ force: true });
    await loadOllamaStatus();
    await refreshModels({ silent: true });
    if (state.page === "library") await loadLibrary({ refresh: true, silent: true });
  } catch (error) {
    if (error?.name === "AbortError") toast(t("Download cancelado."));
    else toast(error.message || t("Não consegui baixar o modelo."), true);
    closeModal({ force: true });
  } finally {
    state.pull = null;
    state.pullAbort = null;
    await loadOllamaStatus();
    render();
  }
}

function cancelPull() {
  state.pullAbort?.abort();
}

function removeModel(model) {
  const inUse = state.profiles.filter((profile) => (profile.model || modelDefault()) === model).length;
  openConfirm({
    title: t("Remover {model}?", { model }),
    subtitle: t("O arquivo será apagado do disco."),
    message: inUse
      ? t("O modelo está em uso por {count} personagem(ns). Elas vão precisar de outro modelo. O histórico não muda.", { count: inUse })
      : t("O modelo será apagado do disco. O histórico das personagens não muda."),
    confirmLabel: t("Remover modelo"),
    onConfirm: async () => {
      try {
        await api("/api/ollama/remove", { method: "POST", body: { model } });
        toast(t("Modelo removido."));
      } catch (error) {
        toast(error.message || t("Não consegui remover o modelo."), true);
      } finally {
        await loadOllamaStatus();
        await refreshModels({ silent: true });
        if (state.page === "library") await loadLibrary({ refresh: true, silent: true });
      }
    }
  });
}

async function unloadModel(model) {
  try {
    await api("/api/ollama/unload", { method: "POST", body: { model } });
    toast(t("Modelo descarregado."));
  } catch (error) {
    toast(error.message || t("Não consegui descarregar o modelo."), true);
  } finally {
    await loadOllamaStatus();
    render();
  }
}

function openBenchmarkModal(model) {
  openModal({
    title: t("Benchmark de {model}", { model }),
    subtitle: t("Mede a velocidade de geração no seu PC. A primeira rodada carrega o modelo."),
    iconHtml: icon.cpu,
    body: `
      <div class="field">
        <span>${t("Rodadas")}</span>
        <select id="benchmark-runs">
          <option value="1">1</option>
          <option value="2" selected>2</option>
          <option value="3">3</option>
        </select>
      </div>
      <div id="benchmark-result"></div>`,
    footer: `<button class="btn ghost" data-action="close-modal">${t("Fechar")}</button>
             <button class="btn primary" data-action="run-benchmark" data-model="${esc(model)}">${icon.spark} ${t("Medir desempenho")}</button>`
  });
}

function benchmarkResultHtml(data) {
  const summary = data.summary ?? {};
  const runs = Array.isArray(data.runs) ? data.runs : [];
  const tps = (value) => (Number.isFinite(value) ? `${formatNumber(value)} tokens/s` : "-");
  return `
    <div class="benchmark-summary">
      <div class="kv"><span>${t("Média")}</span><strong>${tps(summary.averageTokensPerSecond)}</strong></div>
      <div class="kv"><span>${t("Melhor")}</span><strong>${tps(summary.bestTokensPerSecond)}</strong></div>
      <div class="kv"><span>${t("Carregamento")}</span><strong>${formatLatency(summary.firstLoadMs)}</strong></div>
    </div>
    <div class="benchmark-runs">
      ${runs.map((run) => `
        <div class="benchmark-run">
          <strong>${t("Rodada {index}", { index: run.index })}</strong>
          <div class="kv"><span>${t("Geração")}</span><span>${formatLatency(run.evalMs)} · ${tps(run.tokensPerSecond)}</span></div>
          <div class="kv"><span>${t("Prompt")}</span><span>${formatLatency(run.promptEvalMs)} · ${tps(run.promptTokensPerSecond)}</span></div>
          <div class="kv"><span>${t("Total")}</span><span>${formatLatency(run.totalMs)}</span></div>
        </div>`).join("")}
    </div>`;
}

async function runBenchmark(model) {
  if (state.benchmarkBusy) return;
  const runs = Number($("#benchmark-runs")?.value) || 2;
  state.benchmarkBusy = true;
  const button = document.querySelector('[data-action="run-benchmark"]');
  if (button) {
    button.disabled = true;
    button.textContent = t("Medindo...");
  }
  const result = $("#benchmark-result");
  if (result) {
    result.innerHTML = `<div class="empty-state"><div class="loading-orb"></div><strong>${t("Medindo...")}</strong><p>${t("A primeira rodada pode demorar para carregar o modelo.")}</p></div>`;
  }
  try {
    const data = await api("/api/ollama/benchmark", {
      method: "POST",
      body: { model, runs }
    });
    if (result) result.innerHTML = benchmarkResultHtml(data);
    toast(t("Benchmark concluído."));
  } catch (error) {
    if (result) result.innerHTML = `<div class="hint-box">${esc(error.message || t("Não consegui medir o desempenho."))}</div>`;
    toast(error.message || t("Não consegui medir o desempenho."), true);
  } finally {
    state.benchmarkBusy = false;
    if (button) {
      button.disabled = false;
      button.innerHTML = `${icon.spark} ${t("Medir desempenho")}`;
    }
  }
}

async function loadLibrary({ refresh = false, silent = false } = {}) {
  if (state.libraryLoading) return;
  state.libraryLoading = true;
  if (!silent && state.page === "library" && !state.library) render();
  try {
    state.library = await api(`/api/library${refresh ? "?refresh=1" : ""}`);
    state.libraryError = "";
  } catch (error) {
    state.libraryError = error.message || t("Não consegui carregar a biblioteca");
  } finally {
    state.libraryLoading = false;
    if (state.page === "library") render();
  }
}

async function refreshLibrary() {
  await loadLibrary({ refresh: true });
  if (state.libraryError) toast(state.libraryError, true);
  else toast(t("Biblioteca atualizada."));
}

async function applyLibraryPreset(profileId, presetId) {
  const profile = profileById(profileId);
  const preset = libraryPresetById(presetId);
  if (!profile || !preset) return;
  try {
    const updated = await api(`/api/profiles/${encodeURIComponent(profile.id)}`, {
      method: "PUT",
      body: { preset: preset.base, overrides: preset.overrides }
    });
    updateProfileInState(updated);
    render();
    openPresetAppliedModal(updated, preset);
  } catch (error) {
    toast(error.message || t("Não consegui aplicar o preset."), true);
  }
}

function openPresetAppliedModal(profile, preset) {
  openModal({
    title: t("Preset aplicado"),
    subtitle: t("{preset} foi aplicado a {name}.", { preset: t(preset.name), name: profile.name }),
    iconHtml: icon.check,
    body: `
      <p class="modal-text">${t("A potência e os overrides foram atualizados. Persona, histórico e regras do jogo não mudaram.")}</p>
      <div class="kv"><span>${t("Preset")}</span><span>${esc(t(preset.name))}</span></div>
      <div class="kv"><span>${t("Modelo atual")}</span><span><code>${esc(modelLabel(profile))}</code></span></div>
      <div class="kv"><span>${t("Contexto")}</span><span>${formatNumber(preset.options.numCtx)} tokens</span></div>
      <p class="card-note">${t("Este preset não troca o modelo. Para animações contextuais, use qwen2.5:3b ou maior.")}</p>`,
    footer: `<button class="btn ghost" data-action="close-modal">${t("Fechar")}</button>
             <button class="btn primary" data-action="open-power-from-preset" data-profile="${esc(profile.id)}">${t("Ver potência")}</button>`
  });
}

async function applyLibraryRecommendation(profileId, modelName, presetId) {
  const profile = profileById(profileId);
  const preset = libraryPresetById(presetId);
  if (!profile || !preset || !modelName) return;
  try {
    const updated = await api(`/api/profiles/${encodeURIComponent(profile.id)}`, {
      method: "PUT",
      body: { model: modelName, preset: preset.base, overrides: preset.overrides }
    });
    updateProfileInState(updated);
    render();
    openRecommendationAppliedModal(updated, preset, modelName);
  } catch (error) {
    toast(error.message || t("Não consegui aplicar a recomendação."), true);
  }
}

function openRecommendationAppliedModal(profile, preset, modelName) {
  openModal({
    title: t("Recomendação aplicada"),
    subtitle: t("Modelo e preset recomendados foram aplicados a {name}.", { name: profile.name }),
    iconHtml: icon.check,
    body: `
      <div class="kv"><span>${t("Modelo atual")}</span><span><code>${esc(modelName)}</code></span></div>
      <div class="kv"><span>${t("Preset")}</span><span>${esc(t(preset.name))}</span></div>
      <p class="card-note">${t("A primeira resposta pode demorar mais porque o Ollama carrega o modelo.")}</p>`,
    footer: `<button class="btn ghost" data-action="close-modal">${t("Fechar")}</button>
             <button class="btn primary" data-action="open-power-from-preset" data-profile="${esc(profile.id)}">${t("Ver potência")}</button>`
  });
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast(t("Copiado para a área de transferência."));
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
      toast(t("Copiado para a área de transferência."));
    } catch {
      toast(t("Não consegui copiar. Selecione o texto manualmente."), true);
    }
  }
}

function toast(message, isError = false) {
  const element = $("#toast");
  if (!element) return;
  element.textContent = message;
  element.classList.toggle("error", isError);
  element.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => element.classList.remove("show"), 3800);
}

/* ------------------------------- Chrome ------------------------------- */

const PAGE_TITLES = {
  dashboard: "Visão geral",
  agents: "Agentes",
  models: "Modelos",
  library: "Biblioteca",
  power: "Potência",
  chat: "Conversa",
  creator: "Criador",
  viewer: "Modelos 3D",
  tools: "Orbe Tools",
  community: "Comunidade",
  settings: "Configurações"
};

/** Aplica o tema na interface, no meta color-scheme e na barra do Electron. */
function applyTheme(theme) {
  const value = theme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = value;
  document.documentElement.style.colorScheme = value;
  document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", value);
  localStorage.setItem("jenny.theme", value);
  document.dispatchEvent(new CustomEvent("orbe:theme", { detail: { theme: value } }));
  try {
    window.orbe?.setTheme?.(value);
  } catch {
    // Fora do Electron (ou versão antiga do preload) o tema só vale para a UI.
  }
}

function updateChrome() {
  const gateway = state.status?.gateway;
  const provider = state.status?.provider;
  const mode = providerMode();
  const providerName = modeLabel();
  const providerOnline = Boolean(provider?.online);
  const active = activeAgentsCount();

  for (const item of $$(".nav-item")) {
    item.classList.toggle("active", item.dataset.page === state.page);
  }

  const pageTitle = t(PAGE_TITLES[state.page] ?? "Painel");
  const title = $("#titlebar-title");
  if (title) title.textContent = PAGE_TITLES[state.page] ? pageTitle : "Orbe Studio";
  document.title = `Orbe Studio · ${pageTitle}`;

  const sidebar = $("#sidebar-status");
  if (sidebar) {
    sidebar.innerHTML = gateway
      ? `<span class="dot ${mode === "mock" ? "warn" : providerOnline ? "ok" : "warn"}"></span><span>${esc(providerName)}</span>`
      : `<span class="dot bad"></span><span>${t("Gateway offline")}</span>`;
  }

  const statusGateway = $("#status-gateway");
  if (statusGateway) {
    statusGateway.innerHTML = gateway
      ? `<span class="dot ok live"></span><span>${t("Gateway local")}</span>`
      : `<span class="dot bad"></span><span>${t("Gateway offline")}</span>`;
  }

  const statusOllama = $("#status-ollama");
  if (statusOllama) {
    if (!gateway) {
      statusOllama.innerHTML = `<span class="dot"></span><span>${t("Provedor")}</span>`;
    } else if (mode === "mock") {
      statusOllama.innerHTML = `<span class="dot dot-idle"></span><span>${t("Modo teste")}</span>`;
    } else if (providerOnline) {
      statusOllama.innerHTML = `<span class="dot ok"></span><span>${esc(providerName)} · ${countText(provider.modelCount, "modelo", "modelos")}</span>`;
    } else {
      statusOllama.innerHTML = `<span class="dot warn"></span><span>${esc(t("{provider} offline", { provider: providerName }))}</span>`;
    }
  }

  const statusAgents = $("#status-agents");
  if (statusAgents) {
    statusAgents.innerHTML = `<span class="dot ${active > 0 ? "accent live" : "dot-idle"}"></span><span>${countText(active, "agente ativo", "agentes ativos")}</span>`;
  }

  const statusVersion = $("#status-version");
  if (statusVersion) statusVersion.textContent = `v${gateway?.version ?? "1.0.0"}`;
}

function updateLiveStats() {
  if (state.page !== "dashboard") return;
  const agents = document.querySelector('[data-live="agents"]');
  if (agents) agents.innerHTML = `${activeAgentsCount()}<small>${t("no jogo")}</small>`;
  const history = document.querySelector('[data-live="history"]');
  if (history) {
    const count = totalHistory();
    history.innerHTML = `${count}<small>${plural(count, "mensagem", "mensagens")}</small>`;
  }
  updateClientStatus();
}

function updateClientStatus() {
  if (state.page !== "dashboard") return;
  const client = clientInfo();
  const badge = $("#addon-badge");
  if (badge) {
    badge.className = `badge ${client.connected ? "success" : ""}`;
    badge.innerHTML = `${client.connected ? icon.check : icon.info} ${client.connected ? t("Addon conectado") : t("Aguardando o addon")}`;
  }
  const status = $("#addon-status");
  if (status) {
    status.classList.toggle("online", client.connected);
    const dot = status.querySelector(".dot");
    if (dot) dot.className = `dot ${client.connected ? "ok" : "dot-idle"}`;
    const strong = status.querySelector("strong");
    if (strong) {
      strong.textContent = client.seen
        ? t("Última chamada {when} ({route}).", { when: client.when, route: client.route })
        : t("Nenhuma chamada do addon ainda.");
    }
    const detail = status.querySelector(".addon-status-copy span");
    if (detail) {
      detail.textContent = client.seen
        ? t("Total de chamadas: {count}.", { count: formatNumber(client.requests) })
        : t("Abra o jogo para testar a conexão.");
    }
  }
  const healthItem = $('[data-health="client"]');
  if (healthItem) {
    healthItem.classList.toggle("success", client.connected);
    healthItem.classList.toggle("info", !client.connected);
    const detail = healthItem.querySelector(".health-copy span");
    if (detail) {
      detail.textContent = client.seen
        ? t("Última chamada {when} ({route}).", { when: client.when, route: client.route })
        : t("Nenhuma chamada do addon ainda.");
    }
  }
  const checks = dashboardChecks();
  const ready = checks.filter((check) => check.tone === "success").length;
  const healthBadge = $("#health-badge");
  if (healthBadge) {
    healthBadge.className = `badge ${ready === checks.length ? "success" : "warn"}`;
    healthBadge.innerHTML = `${ready === checks.length ? icon.check : icon.warning} ${t("{ok} de {total} prontos", { ok: ready, total: checks.length })}`;
  }
}

/* ------------------------------- Render ------------------------------- */

function render() {
  if (!state.ready) return;
  updateChrome();

  const main = $("#main");
  if (!main) return;

  if (state.ageBlocked) {
    main.innerHTML = renderAgeBlocked();
    return;
  }

  const draft = state.page === "chat" ? ($("#chat-input")?.value ?? "") : "";
  let html;
  switch (state.page) {
    case "agents": html = renderAgents(); break;
    case "models": html = renderModels(); break;
    case "library": html = renderLibrary(); break;
    case "power": html = renderPower(); break;
    case "chat": html = renderChat(); break;
    case "creator": html = renderCreator(); break;
    case "viewer": html = renderViewerPage(); break;
    case "tools": html = renderTools(); break;
    case "community": html = renderCommunity(); break;
    case "settings": html = renderSettings(); break;
    default: html = renderDashboard(); break;
  }

  disposeViewer();
  main.innerHTML = html;

  if (state.page === "viewer") mountViewer({ toast });

  if (state.page === "creator") applyPackFilter();

  if (state.page === "chat") {
    if (draft) {
      const input = $("#chat-input");
      if (input) input.value = draft;
    }
    ensureChatHistory(state.chatProfile);
    const input = $("#chat-input");
    if (input) input.focus();
  }
}

function renderBootError(error) {
  const main = $("#main");
  if (!main) return;
  state.ready = false;
  main.innerHTML = `
    <div class="card boot-error">
      <div class="model-icon">${icon.warning}</div>
      <h1>${t("Não consegui falar com o gateway")}</h1>
      <p>${esc(error.message)}</p>
      <p class="card-note">${t("O gateway local roda junto com este painel. Feche outras instâncias e tente de novo.")}</p>
      <button class="btn primary" data-action="retry">${icon.refresh} ${t("Tentar de novo")}</button>
    </div>`;
}

async function loadAll({ announce = false } = {}) {
  const toolsRequest = api("/api/tools").catch((error) => ({
    packs: [],
    stats: null,
    error: error.message
  }));
  const communityRequest = api("/api/community").catch((error) => ({
    submissions: [],
    error: error.message
  }));
  const metricsRequest = api("/api/metrics").catch(() => null);
  const ttsRequest = api("/api/tts/status").catch(() => null);
  const ollamaRequest = api("/api/ollama/status").catch(() => null);
  const [status, profilesData, modelsData, logsData, packsData, toolsData, communityData, metricsData, ttsData, ollamaData] = await Promise.all([
    api("/api/status"),
    api("/api/profiles"),
    api("/api/models"),
    api("/api/logs"),
    api("/api/packs"),
    toolsRequest,
    communityRequest,
    metricsRequest,
    ttsRequest,
    ollamaRequest
  ]);

  state.status = status;
  state.settings = status.settings;
  state.providers = status.providers ?? null;
  state.secrets = status.secrets ?? null;
  state.profiles = profilesData.profiles ?? [];
  state.presets = (profilesData.presets?.length ? profilesData.presets : status.presets) ?? [];
  state.models = modelsData;
  state.ollama = ollamaData;
  state.logs = logsData.logs ?? [];
  state.metrics = metricsData;
  state.tts = ttsData;
  state.packs = packsData.packs ?? [];
  state.packStats = packsData.stats ?? null;
  state.packMeta = {
    format: packsData.format ?? "orbe-pack",
    schemaVersion: packsData.schemaVersion ?? 1,
    languages: packsData.languages ?? ["pt_br", "en", "es", "ru", "multi"],
    mediaTypes: packsData.mediaTypes ?? ["image/png", "image/jpeg", "image/webp", "image/gif"]
  };
  state.tools = toolsData.packs ?? [];
  state.toolsStats = toolsData.stats ?? null;
  state.toolsError = toolsData.error ?? "";
  state.toolsMeta = {
    format: toolsData.format ?? "orbe-tools",
    schemaVersion: toolsData.schemaVersion ?? 1,
    updatedAt: toolsData.updatedAt ?? null
  };
  state.community = communityData.submissions ?? [];
  state.communityStats = communityData.stats ?? null;
  state.communityError = communityData.error ?? "";
  state.communityMeta = {
    format: communityData.format ?? "orbe-community-submission",
    schemaVersion: communityData.schemaVersion ?? 1,
    noticeVersion: communityData.noticeVersion ?? 1,
    notes: communityData.notes ?? { min: 20, max: 1200 }
  };
  if (!state.communityPack) state.communityPack = state.packs[0]?.id ?? "";
  if (state.communityPack && !state.packs.some((pack) => pack.id === state.communityPack)) {
    state.communityPack = state.packs[0]?.id ?? "";
  }

  setLanguage(status.settings?.language ?? "auto");
  applyTheme(status.settings?.theme ?? "dark");
  applyStaticTranslations();

  if (!profileById(state.chatProfile)) state.chatProfile = state.profiles[0]?.id ?? "jenny";
  if (!profileById(state.powerAgent)) state.powerAgent = state.profiles[0]?.id ?? "jenny";

  state.ready = true;
  render();
  if (!state.updaterInitialized) initUpdater();
  maybeShowAgeNotice();
  if (ageNoticeAccepted() && !maybeShowWizard()) maybeShowHelp();
  if (state.page === "library" && !state.library && !state.libraryLoading) loadLibrary();
  if (announce) toast(t("Dados atualizados."));
}

async function refreshAll() {
  if (state.refreshing) return;
  state.refreshing = true;
  try {
    await loadAll({ announce: true });
  } catch (error) {
    toast(error.message, true);
  } finally {
    state.refreshing = false;
  }
}

async function refreshStatus() {
  try {
    const status = await api("/api/status");
    state.status = status;
    state.settings = status.settings;
    state.providers = status.providers ?? state.providers;
    state.secrets = status.secrets ?? state.secrets;
    updateChrome();
    updateLiveStats();
  } catch {
    state.status = null;
    updateChrome();
  }
}

function applyGatewayTokenResult(result) {
  if (!state.status) return;
  state.status.gateway = {
    ...(state.status.gateway ?? {}),
    token: String(result?.token ?? ""),
    tokenConfigured: Boolean(result?.tokenConfigured ?? result?.token),
    tokenManaged: Boolean(result?.tokenManaged),
    tokenSource: String(result?.tokenSource ?? "none")
  };
}

function generateGatewayToken() {
  const info = gatewayTokenInfo();
  if (info.source === "config") {
    toast(t("O token vem de config.json ou GATEWAY_TOKEN e não pode ser alterado pela interface."), true);
    return;
  }
  if (!info.configured) {
    performGenerateGatewayToken();
    return;
  }
  openConfirm({
    title: t("Gerar novo token?"),
    message: t("O token atual deixa de funcionar. Atualize o gameKey do addon logo depois."),
    subtitle: t("O addon precisa do token novo."),
    confirmLabel: t("Gerar token"),
    confirmTone: "primary",
    iconHtml: icon.refresh,
    onConfirm: performGenerateGatewayToken
  });
}

async function performGenerateGatewayToken() {
  closeModal();
  try {
    const result = await api("/api/gateway/token", { method: "POST" });
    if (state.status) applyGatewayTokenResult(result);
    else await refreshStatus();
    render();
    toast(t("Token gerado. Copie e cole no gameKey do addon."));
  } catch (error) {
    toast(error.message, true);
  }
}

function removeGatewayToken() {
  const info = gatewayTokenInfo();
  if (info.source === "config") {
    toast(t("O token vem de config.json ou GATEWAY_TOKEN e não pode ser alterado pela interface."), true);
    return;
  }
  openConfirm({
    title: t("Remover o token?"),
    message: t("O gateway volta a aceitar chamadas sem token. Use apenas se precisar de compatibilidade com um addon antigo."),
    confirmLabel: t("Remover token"),
    onConfirm: performRemoveGatewayToken
  });
}

async function performRemoveGatewayToken() {
  closeModal();
  try {
    const result = await api("/api/gateway/token", { method: "DELETE" });
    if (state.status) applyGatewayTokenResult(result);
    else await refreshStatus();
    render();
    toast(t("Token removido. O gateway volta a aceitar chamadas sem token."));
  } catch (error) {
    toast(error.message, true);
  }
}

async function updateAppPreference(key, enabled) {
  if (!window.orbe?.setAppPreferences) {
    toast(t("A bandeja e a inicialização automática só existem no aplicativo desktop."), true);
    render();
    return;
  }
  try {
    const result = await window.orbe.setAppPreferences({ [key]: enabled === true });
    state.appPreferences = result;
    render();
    if (result?.error === "autoStart") {
      toast(t("Não consegui registrar o app para iniciar com o Windows."), true);
    } else {
      toast(t("Preferências do aplicativo salvas."));
    }
  } catch (error) {
    toast(error.message || t("Não consegui alterar essa preferência."), true);
    render();
  }
}

async function refreshTtsStatus() {
  try {
    state.tts = await api("/api/tts/status");
  } catch {
    // Mantém o último status conhecido; a próxima atualização tenta de novo.
  }
}

function navigate(page) {
  if (!PAGE_TITLES[page]) return;
  state.page = page;
  localStorage.setItem("jenny.page", page);
  closeModal();
  render();
  const main = $("#main");
  if (main) main.scrollTop = 0;
  if (page === "library" && !state.library && !state.libraryLoading) loadLibrary();
}

/* ------------------------------- Eventos ------------------------------- */

function bindEvents() {
  document.addEventListener("click", async (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    const action = target.dataset.action;

    try {
      switch (action) {
        case "navigate":
          navigate(target.dataset.page);
          break;
        case "refresh":
          await refreshAll();
          break;
        case "retry":
          await boot();
          break;
        case "download-backup":
          await downloadBackup();
          break;
        case "backup-now":
          await runAutoBackupNow();
          break;
        case "open-restore":
          openRestoreModal();
          break;
        case "restore-pick":
          await loadRestorePreview({ name: target.dataset.name });
          break;
        case "restore-file":
          $("#restore-file-input")?.click();
          break;
        case "restore-back":
          state.restorePreview = null;
          state.restoreSource = null;
          renderRestoreModal();
          break;
        case "restore-section":
          toggleRestoreSection(target.dataset.section);
          break;
        case "restore-confirm":
          await performRestore();
          break;
        case "open-backup-folder":
          await openBackupFolder();
          break;
        case "copy-diagnostics":
          await copyDiagnostics();
          break;
        case "download-diagnostics":
          await downloadDiagnostics();
          break;
        case "download-catalog":
          await downloadCatalog();
          break;
        case "test-connection":
          await testConnection();
          break;
        case "generate-gateway-token":
          generateGatewayToken();
          break;
        case "remove-gateway-token":
          removeGatewayToken();
          break;
        case "check-update":
          await checkForUpdate();
          break;
        case "check-app-update":
          await checkAppUpdate();
          break;
        case "download-app-update":
          await downloadAppUpdate();
          break;
        case "install-app-update":
          installAppUpdate();
          break;
        case "dismiss-update":
          state.updateDismissed = target.dataset.version ?? "";
          localStorage.setItem("jenny.updateDismissed", state.updateDismissed);
          render();
          break;
        case "open-logs":
          await openLogsModal();
          break;
        case "filter-logs":
          state.logFilter = target.dataset.filter ?? "all";
          renderLogsModal();
          break;
        case "copy-logs":
          await copyLogs();
          break;
        case "download-logs":
          downloadLogs();
          break;
        case "download-support":
          await downloadSupportBundle();
          break;
        case "open-palette":
          openPalette();
          break;
        case "palette-run":
          await runPaletteEntry(target.dataset.palette);
          break;
        case "accept-age":
          await acceptAgeNotice();
          break;
        case "decline-age":
          declineAgeNotice();
          break;
        case "review-age":
          reviewAgeNotice();
          break;
        case "new-pack":
          await openPackEditor();
          break;
        case "edit-pack":
          await openPackEditor(target.dataset.pack);
          break;
        case "export-pack":
          await exportPack(target.dataset.pack);
          break;
        case "delete-pack":
          deletePack(target.dataset.pack);
          break;
        case "apply-pack":
          await openApplyPackModal(target.dataset.pack);
          break;
        case "revert-pack":
          revertPack(target.dataset.profile);
          break;
        case "import-pack":
          $("#pack-import-input")?.click();
          break;
        case "install-tool":
          await installTool(target.dataset.tool);
          break;
        case "tool-details":
          openToolDetails(target.dataset.tool);
          break;
        case "community-download":
          await downloadCommunityFile(target.dataset.submission, target.dataset.kind);
          break;
        case "community-copy":
          await copyCommunitySubmission(target.dataset.submission);
          break;
        case "community-delete":
          deleteCommunitySubmission(target.dataset.submission);
          break;
        case "confirm-pack-import":
          await importPack();
          break;
        case "pick-pack-cover":
          $("#pack-cover-input")?.click();
          break;
        case "remove-pack-cover":
          if (state.packDraft) {
            state.packDraft.media = (state.packDraft.media ?? []).filter((item) => item.id !== "cover");
            state.packDraft.cover = "";
            updatePackCoverPreview();
          }
          break;
        case "add-pack-persona":
          addPackItem("persona");
          break;
        case "add-pack-prompt":
          addPackItem("prompt");
          break;
        case "add-pack-skill":
          addPackItem("skill");
          break;
        case "add-pack-preset":
          addPackItem("preset");
          break;
        case "remove-pack-item":
          target.closest(".pack-item")?.remove();
          break;
        case "copy":
          await copyText(target.dataset.copy ?? "");
          break;
        case "stop-chat":
          stopChat();
          break;
        case "regenerate":
          await regenerateChat();
          break;
        case "open-inspector":
          await openInspectorModal();
          break;
        case "open-compare":
          openCompareModal();
          break;
        case "close-modal":
          if (state.wizardOpen) finishWizard();
          else closeModal();
          break;
        case "confirm": {
          const run = confirmAction;
          confirmAction = null;
          if (run) await run();
          closeModal();
          break;
        }
        case "edit-agent":
          openAgentModal(target.dataset.profile);
          break;
        case "agent-chat":
          state.chatProfile = target.dataset.profile;
          localStorage.setItem("jenny.chatProfile", state.chatProfile);
          navigate("chat");
          break;
        case "open-history":
          await openHistoryModal(target.dataset.profile);
          break;
        case "refresh-models":
          await refreshModels();
          break;
        case "ollama-start":
          await startOllama();
          break;
        case "ollama-stop":
          stopOllama();
          break;
        case "ollama-refresh":
          await loadOllamaStatus({ renderPage: true });
          await refreshModels({ silent: true });
          break;
        case "pull-model":
          await pullModel(target.dataset.model ?? "");
          break;
        case "cancel-pull":
          cancelPull();
          break;
        case "remove-model":
          removeModel(target.dataset.model);
          break;
        case "unload-model":
          await unloadModel(target.dataset.model);
          break;
        case "benchmark-model":
          openBenchmarkModal(target.dataset.model);
          break;
        case "run-benchmark":
          await runBenchmark(target.dataset.model);
          break;
        case "refresh-library":
          await refreshLibrary();
          break;
        case "open-help":
          openHelpModal();
          break;
        case "open-wizard":
          openWizard("welcome");
          break;
        case "wizard-next":
          wizardNext();
          break;
        case "wizard-back":
          wizardBack();
          break;
        case "wizard-skip":
        case "wizard-finish":
          finishWizard();
          break;
        case "wizard-open-chat":
          finishWizard({ showHelp: false, goChat: true });
          break;
        case "wizard-start-ollama":
          await startOllama();
          if (state.wizardOpen && state.wizardStep === "backend") renderWizard();
          break;
        case "wizard-refresh-backend":
          await refreshWizardBackend();
          break;
        case "wizard-pull":
          await wizardPullModel(target.dataset.model ?? "");
          break;
        case "wizard-enable-voice":
          await wizardEnableVoice();
          break;
        case "wizard-test-voice":
          await wizardTestVoice(target);
          break;
        case "wizard-open-settings":
          wizardOpenSettings();
          break;
        case "wizard-test-connection":
          await wizardTestConnection();
          break;
        case "apply-library-preset":
          await applyLibraryPreset(target.dataset.profile, target.dataset.preset);
          break;
        case "apply-library-recommendation":
          await applyLibraryRecommendation(target.dataset.profile, target.dataset.model, target.dataset.preset);
          break;
        case "open-power-from-preset":
          state.powerAgent = target.dataset.profile;
          localStorage.setItem("jenny.powerAgent", state.powerAgent);
          navigate("power");
          break;
        case "set-default-model":
          await setDefaultModel(target.dataset.model);
          break;
        case "set-cloud-model":
          await setCloudModel(target.dataset.model);
          break;
        case "test-provider":
          await testProvider(target.dataset.provider, target.closest("form"));
          break;
        case "test-tts":
          await testTts(target);
          break;
        case "remove-provider-key":
          await removeProviderKey(target.dataset.provider);
          break;
        case "assign-model":
          openAssignModelModal(target.dataset.model);
          break;
        case "reset-power": {
          const form = target.closest("form");
          if (form) {
            for (const field of OVERRIDE_FIELDS) {
              const input = form.elements.namedItem(field.key);
              if (input instanceof HTMLInputElement) input.value = "";
            }
            form.querySelectorAll(".preset-card").forEach((card) => card.classList.remove("selected"));
            const balanced = form.querySelector('input[name="preset"][value="balanced"]');
            if (balanced) balanced.checked = true;
            balanced?.closest(".preset-card")?.classList.add("selected");
            syncPresetPlaceholders(form);
          }
          break;
        }
        case "clear-chat-history":
          openConfirm({
            title: t("Limpar histórico"),
            message: t("Todas as conversas desta personagem serão apagadas deste computador."),
            confirmLabel: t("Apagar histórico"),
            onConfirm: () => clearHistory(target.dataset.profile)
          });
          break;
        case "clear-history":
          closeModal();
          openConfirm({
            title: t("Limpar histórico"),
            message: t("Todas as conversas desta personagem serão apagadas deste computador."),
            confirmLabel: t("Apagar histórico"),
            onConfirm: () => clearHistory(target.dataset.profile)
          });
          break;
        case "clear-all-history":
          openConfirm({
            title: t("Apagar todo o histórico"),
            message: t("As conversas de todas as personagens serão apagadas. Os perfis, modelos e configurações continuam."),
            confirmLabel: t("Apagar tudo"),
            onConfirm: clearAllHistory
          });
          break;
        case "clear-memory":
          openConfirm({
            title: t("Limpar memória"),
            message: t("O resumo das falas antigas desta personagem será apagado. O histórico recente continua."),
            confirmLabel: t("Apagar memória"),
            onConfirm: () => clearMemory(target.dataset.profile)
          });
          break;
        case "refresh-metrics":
          await refreshMetrics();
          break;
        case "clear-metrics":
          openConfirm({
            title: t("Limpar métricas"),
            message: t("As medições de latência e memória serão apagadas. As conversas não são afetadas."),
            confirmLabel: t("Apagar métricas"),
            onConfirm: clearMetrics
          });
          break;
        case "apply-recommendation":
          await applyRecommendation(target.dataset.profile);
          break;
        case "switch-backend":
          await switchBackend(target.dataset.mode);
          break;
        case "suggest": {
          const input = $("#chat-input");
          if (input) {
            input.value = target.dataset.text ?? "";
            input.focus();
          }
          break;
        }
        case "open-data-dir":
          if (window.orbe?.openDataDir) {
            const result = await window.orbe.openDataDir();
            if (result) toast(result, true);
          } else {
            toast(t("Abra a pasta indicada na linha “Pasta de dados”."), false);
          }
          break;
        default:
          break;
      }
    } catch (error) {
      toast(error.message || t("Algo deu errado."), true);
    }
  });

  document.addEventListener("input", (event) => {
    const target = event.target;
    if (target.id === "creator-search") {
      state.packFilter.query = target.value;
      applyPackFilter();
    }
    if (target.name === "notes" && target.closest("form[data-form='community-submit']")) {
      state.communityNotes = target.value;
    }
  });

  document.addEventListener("change", async (event) => {
    const target = event.target;

    if (target.id === "creator-kind") {
      state.packFilter.kind = target.value;
      applyPackFilter();
      return;
    }

    if (target.id === "pack-import-input") {
      const file = target.files?.[0];
      target.value = "";
      await handlePackFile(file);
      return;
    }

    if (target.id === "restore-file-input") {
      const file = target.files?.[0];
      target.value = "";
      await handleRestoreFile(file);
      return;
    }

    if (target.dataset.change === "pack-cover") {
      try {
        await handlePackCover(target);
      } catch (error) {
        toast(error.message, true);
      }
      return;
    }

    if (target instanceof HTMLInputElement && target.name === "preset") {
      const grid = target.closest(".preset-grid");
      if (grid) {
        grid.querySelectorAll(".preset-card").forEach((card) => {
          card.classList.toggle("selected", card.contains(target));
        });
      }
      const form = target.closest("form");
      if (form) syncPresetPlaceholders(form);
      return;
    }

    if (target.dataset.change === "apply-profile") {
      const form = target.closest("form[data-form='apply-pack']");
      if (!form || !state.applyPack) return;
      const selection = applySelectionFromForm(form);
      selection.profileId = target.value;
      await openApplyPackModal(state.applyPack.pack.id, { pack: state.applyPack.pack, ...selection });
      return;
    }

    if (target.dataset.change === "cloud-preset") {
      applyCloudPreset(target);
      return;
    }

    if (target.dataset.change === "app-preference") {
      await updateAppPreference(target.dataset.preference, target.checked);
      return;
    }

    if (target.dataset.change === "cloud-free-model") {
      const form = target.closest("form");
      const modelInput = form?.elements.namedItem("model");
      if (target.value && modelInput instanceof HTMLInputElement) modelInput.value = target.value;
      return;
    }

    if (target.dataset.change === "ollama-keep-alive") {
      await saveOllamaKeepAlive(target.value);
      return;
    }

    if (target.dataset.change === "power-agent") {
      state.powerAgent = target.value;
      localStorage.setItem("jenny.powerAgent", state.powerAgent);
      render();
      return;
    }

    if (target.dataset.change === "library-profile") {
      state.libraryProfile = target.value;
      localStorage.setItem("jenny.libraryProfile", state.libraryProfile);
      render();
      return;
    }

    if (target.dataset.change === "community-pack") {
      const notes = target.closest("form")?.elements?.namedItem("notes")?.value;
      if (typeof notes === "string") state.communityNotes = notes;
      state.communityPack = target.value;
      render();
      return;
    }

    if (target.dataset.change === "chat-profile") {
      state.chatProfile = target.value;
      localStorage.setItem("jenny.chatProfile", state.chatProfile);
      state.chatMessages.delete(state.chatProfile);
      render();
      return;
    }
  });

  document.addEventListener("submit", async (event) => {
    const form = event.target.closest("form[data-form]");
    if (!form) return;
    event.preventDefault();

    try {
      switch (form.dataset.form) {
        case "agent":
          await saveAgent(form);
          break;
        case "power":
          await savePower(form);
          break;
        case "settings":
          await saveSettings(form);
          break;
        case "tts":
          await saveTts(form);
          break;
        case "assign-model":
          await saveAssignModel(form);
          break;
        case "community-submit":
          await submitCommunity(form);
          break;
        case "provider":
          await saveProviderForm(form);
          break;
        case "chat":
          await sendChat(form);
          break;
        case "ollama-pull":
          await pullModel(form.elements.namedItem("model")?.value);
          break;
        case "compare":
          await runComparison(form);
          break;
        case "pack":
          await savePack(form);
          break;
        case "apply-pack":
          await submitApplyPack(form);
          break;
        default:
          break;
      }
    } catch (error) {
      toast(error.message || t("Não consegui salvar."), true);
    }
  });

  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openPalette();
      return;
    }

    if (event.target instanceof HTMLTextAreaElement) {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        event.target.closest("form")?.requestSubmit();
      }
      return;
    }

    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey) {
      const pages = ["dashboard", "agents", "models", "library", "power", "chat", "creator", "tools", "community", "settings"];
      const index = Number(event.key) - 1;
      if (index >= 0 && index < pages.length) {
        event.preventDefault();
        navigate(pages[index]);
      }
    }
  });

  const palette = $("#palette");
  palette?.addEventListener("input", (event) => {
    if (event.target.id === "palette-input") {
      state.paletteIndex = 0;
      renderPalette();
    }
  });
  palette?.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Enter") return;
    const entries = paletteFiltered();
    if (event.key === "Enter") {
      const entry = entries[state.paletteIndex];
      if (entry) {
        event.preventDefault();
        runPaletteEntry(entry.id);
      }
      return;
    }
    event.preventDefault();
    if (entries.length === 0) return;
    const delta = event.key === "ArrowDown" ? 1 : -1;
    state.paletteIndex = (state.paletteIndex + delta + entries.length) % entries.length;
    renderPalette();
  });
  palette?.addEventListener("click", (event) => {
    if (event.target === palette) closePalette();
  });

  const modal = $("#modal");
  modal?.addEventListener("click", (event) => {
    if (event.target !== modal) return;
    if (state.ageGateOpen || state.wizardOpen) return;
    closeModal();
  });
  modal?.addEventListener("cancel", (event) => {
    if (!state.ageGateOpen && !state.wizardOpen) return;
    event.preventDefault();
    if (state.wizardOpen) finishWizard();
  });
  modal?.addEventListener("close", () => {
    confirmAction = null;
    state.packDraft = null;
    state.packImport = null;
    state.applyPack = null;
    state.restoreSource = null;
    state.restorePreview = null;
    state.restoreBusy = false;
    state.ageGateOpen = false;
    state.wizardOpen = false;
    modal.classList.remove("wide", "locked");
  });

  window.setInterval(() => {
    if (document.hidden) return;
    refreshStatus();
  }, 12000);
}

/* ------------------------------- Boot ------------------------------- */

async function boot() {
  document.body.classList.toggle("electron", Boolean(window.orbe?.isElectron));
  applyTheme(localStorage.getItem("jenny.theme") || "dark");
  updateChrome();

  if (window.orbe?.getAppPreferences) {
    try {
      state.appPreferences = await window.orbe.getAppPreferences();
    } catch {
      // A interface continua funcionando sem as preferências nativas.
    }
  }
  window.orbe?.onAppPreferences?.((value) => {
    state.appPreferences = value;
    if (state.page === "settings") render();
  });

  try {
    await loadAll();
  } catch (error) {
    renderBootError(error);
  }
}

bindEvents();
boot();
