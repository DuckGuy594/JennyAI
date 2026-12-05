import fs from "node:fs";
import path from "node:path";
import { AUTO_BACKUP_DEFAULTS, normalizeAutoBackupSettings } from "./auto-backup.js";
import { PROFILE_STATE_VERSION } from "./formats.js";
import { emptyMemory, foldHistory, normalizeMemory } from "./memory.js";
import { normalizeKeepAlive } from "./ollama.js";
import { isPreset, sanitizeOverrides } from "./presets.js";
import { fallbackReply, isMetaReply } from "./protocol.js";

const MAX_HISTORY = 24;
const HISTORY_KEEP = 16;
export const STATE_VERSION = PROFILE_STATE_VERSION;
const PROFILE_PROMPT_LIMIT = 8000;
const PROFILE_IMPORT_LIMIT = 200;
export const SAVED_PROMPTS_LIMIT = 12;
export const AGE_NOTICE_VERSION = 1;

export const UI_LANGUAGES = Object.freeze(["pt_br", "en", "es", "ru"]);
export const UI_LANGUAGE_AUTO = "auto";
export const UI_THEMES = Object.freeze(["dark", "light"]);
const UI_LOCALES = Object.freeze({
  pt_br: "pt-BR",
  en: "en-US",
  es: "es-ES",
  ru: "ru-RU"
});

// O idioma da interface pode seguir o sistema. A correspondência é feita pelo
// idioma base para que pt-PT use o português disponível e es-MX use o espanhol,
// em vez de cair no inglês por causa da região.
export function detectUiLanguage(locale) {
  const tag = String(locale ?? "").trim().toLowerCase().replace(/_/g, "-");
  const base = tag.split("-")[0];
  if (base === "pt") return "pt_br";
  if (base === "en") return "en";
  if (base === "es") return "es";
  if (base === "ru") return "ru";
  return "en";
}

function systemLocale() {
  const fromEnv = String(process.env.ORBE_SYSTEM_LOCALE ?? "").trim();
  if (fromEnv) return fromEnv;
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    return "en";
  }
}

export function resolveUiLanguage(language, locale = systemLocale()) {
  if (UI_LANGUAGES.includes(language)) return language;
  if (language === UI_LANGUAGE_AUTO || language == null || language === "") {
    return detectUiLanguage(locale);
  }
  return "en";
}

export const CHARACTERS = Object.freeze([
  { id: "jenny", name: "Jenny", tagline: "Curiosa, brincalhona e afetuosa." },
  { id: "mika", name: "Mika", tagline: "Reservada, sensível e observadora." },
  { id: "lucy", name: "Lucy", tagline: "Expansiva, energética e leal." },
  { id: "bia", name: "Bia", tagline: "Guardiã corajosa, doce e manhosa." },
  { id: "slime", name: "Slime Girl", tagline: "Curiosa, irrequieta e contagiante." },
  { id: "galath", name: "Galath", tagline: "Sarcástica, independente e protetora." }
]);

const CHARACTER_ORDER = new Map(CHARACTERS.map((character, index) => [character.id, index]));
const CHARACTER_IDS = new Set(CHARACTERS.map((character) => character.id));

const NAME_ALIASES = {
  jenny: "jenny",
  mika: "mika",
  lucy: "lucy",
  bia: "bia",
  slime: "slime",
  "slime-girl": "slime",
  slimegirl: "slime",
  galath: "galath"
};

const DEFAULT_SETTINGS = Object.freeze({
  defaultModel: "",
  defaultPreset: "balanced",
  theme: "dark",
  language: UI_LANGUAGE_AUTO,
  autoUpdate: true,
  autoBackupEnabled: AUTO_BACKUP_DEFAULTS.autoBackupEnabled,
  autoBackupHours: AUTO_BACKUP_DEFAULTS.autoBackupHours,
  autoBackupKeep: AUTO_BACKUP_DEFAULTS.autoBackupKeep,
  llmMode: "",
  // Vazio = usa o keep_alive do preset. Preenchido = escolha explícita do
  // gerenciador do Ollama ("0" descarrega ao terminar, "-1" mantém para sempre).
  ollamaKeepAlive: "",
  // Configuração não secreta dos provedores de nuvem. A chave fica no
  // secrets.json; aqui só entram endereço e nome do modelo.
  openaiUrl: "",
  openaiModel: "",
  geminiUrl: "",
  geminiModel: "",
  // Voz local: os campos só entram quando o usuário muda a preferência.
  // Sem eles, valem os padrões do config.json (SAPI automático).
  // Aviso 18+ de primeiro uso. Não é verificação de idade; é posicionamento
  // e registro de que o usuário leu os termos do aplicativo.
  ageNoticeAccepted: false,
  ageNoticeVersion: 0,
  ageNoticeAcceptedAt: null
});

const LLM_MODES = new Set(["", "mock", "ollama", "openai", "gemini"]);

function cleanUrl(value) {
  const text = String(value ?? "").trim().slice(0, 500);
  if (!text) return "";
  try {
    const url = new URL(text);
    return url.protocol === "http:" || url.protocol === "https:" ? text : "";
  } catch {
    return "";
  }
}

function cleanModel(value) {
  return String(value ?? "").trim().slice(0, 200);
}

const TEST_PROMPTS = Object.freeze({
  pt_br: (name) => `Você é ${name}, uma companheira que vive no mundo de Minecraft ao lado do jogador. `
    + "Responda em português do Brasil, em primeira pessoa, com no máximo duas frases curtas. "
    + "Reaja ao que o jogador diz e ao contexto do jogo. Seja carinhosa sem exageros. "
    + "Não use emojis, markdown nem ações entre asteriscos.",
  en: (name) => `You are ${name}, a companion who lives in the Minecraft world alongside the player. `
    + "Reply in English, in first person, with at most two short sentences. "
    + "React to what the player says and to the game context. Be affectionate without overdoing it. "
    + "Do not use emojis, markdown or actions between asterisks.",
  es: (name) => `Eres ${name}, una compañera que vive en el mundo de Minecraft junto al jugador. `
    + "Responde en español, en primera persona, con un máximo de dos frases cortas. "
    + "Reacciona a lo que dice el jugador y al contexto del juego. Sé cariñosa sin exagerar. "
    + "No uses emojis, markdown ni acciones entre asteriscos.",
  ru: (name) => `Ты ${name}, спутница, которая живёт в мире Minecraft рядом с игроком. `
    + "Отвечай по-русски, от первого лица, не более двух коротких предложений. "
    + "Реагируй на слова игрока и контекст игры. Будь ласковой без перебора. "
    + "Не используй эмодзи, markdown и действия в звёздочках."
});

export function defaultTestPrompt(name, language = UI_LANGUAGE_AUTO, locale) {
  const resolved = resolveUiLanguage(language, locale);
  return (TEST_PROMPTS[resolved] ?? TEST_PROMPTS.en)(name);
}

export class ProfileError extends Error {
  constructor(message, { status = 400, code = "invalid" } = {}) {
    super(message);
    this.name = "ProfileError";
    this.status = status;
    this.code = code;
  }
}

/**
 * O arquivo foi gravado por uma versão mais nova. Nada é renomeado nem
 * regravado: o app para com uma mensagem clara para não perder campos que esta
 * versão ainda não conhece.
 */
export class ProfileStateVersionError extends Error {
  constructor(version) {
    super(
      `profiles.json usa o formato ${version}; esta versão do Orbe Studio entende até ${STATE_VERSION}. `
      + "Atualize o aplicativo ou restaure um backup."
    );
    this.name = "ProfileStateVersionError";
    this.code = "profile_state_newer";
    this.version = version;
  }
}

function normalizeId(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "npc";
}

function trimText(value, max) {
  return String(value ?? "").trim().slice(0, max);
}

/**
 * Monta o bloco de content skills escolhido pelo usuário. O texto é apenas
 * orientação de tom, estilo e lore; o cabeçalho fixo lembra o modelo de que as
 * regras do jogo, ferramentas, consentimento e relações continuam acima.
 */
function contentSkillBlock(skills) {
  const body = skills
    .map((skill) => `## ${trimText(skill.name, 60)}\n${trimText(skill.instruction, 4000)}`)
    .join("\n\n");
  return [
    "[Orbe content skills — user-selected tone, style and lore guidance]",
    "Follow these only when they do not conflict with the game's rules, tools, consent, relationships, scenes, safety or the character's identity.",
    body,
    "[/Orbe content skills]"
  ].join("\n");
}

function normalizeSavedPrompts(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => item && typeof item === "object" && !Array.isArray(item))
    .slice(0, SAVED_PROMPTS_LIMIT)
    .map((item, index) => ({
      id: trimText(item.id, 80) || `prompt-${index + 1}`,
      title: trimText(item.title, 80),
      text: trimText(item.text, PROFILE_PROMPT_LIMIT)
    }))
    .filter((item) => item.text);
}

function normalizePreviousPack(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return {
    customPrompt: trimText(value.customPrompt, PROFILE_PROMPT_LIMIT),
    tagline: trimText(value.tagline, 160),
    preset: isPreset(value.preset) ? value.preset : "balanced",
    overrides: sanitizeOverrides(value.overrides),
    savedPrompts: normalizeSavedPrompts(value.savedPrompts)
  };
}

function normalizeAppliedPack(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const previous = normalizePreviousPack(value.previous);
  const packId = trimText(value.packId, 80);
  if (!previous || !packId) return null;
  const promptCount = Math.trunc(Number(value.promptCount));
  const skillCount = Math.trunc(Number(value.skillCount));
  const skillIds = Array.isArray(value.skillIds)
    ? value.skillIds.map((id) => trimText(id, 80)).filter(Boolean).slice(0, 20)
    : [];
  return {
    packId,
    packName: trimText(value.packName, 80) || packId,
    packVersion: trimText(value.packVersion, 24) || "1.0.0",
    packAuthor: trimText(value.packAuthor, 80),
    kind: trimText(value.kind, 24) || "mixed",
    personaId: trimText(value.personaId, 80),
    personaName: trimText(value.personaName, 60),
    presetId: trimText(value.presetId, 80),
    presetName: trimText(value.presetName, 60),
    promptCount: Number.isFinite(promptCount) ? Math.max(0, Math.min(SAVED_PROMPTS_LIMIT, promptCount)) : 0,
    skillIds,
    skillCount: Number.isFinite(skillCount) ? Math.max(0, Math.min(20, skillCount)) : skillIds.length,
    appliedAt: Number.isFinite(Number(value.appliedAt)) ? Number(value.appliedAt) : now(),
    previous
  };
}

export function profileKeyFor(agent) {
  const raw = normalizeId(agent?.shortName || agent?.name || "npc");
  return NAME_ALIASES[raw] ?? raw;
}

function now() {
  return Date.now();
}

function emptyProfile(character, preset = "balanced") {
  const timestamp = now();
  return {
    id: character.id,
    name: character.name,
    tagline: character.tagline,
    model: "",
    preset: isPreset(preset) ? preset : "balanced",
    overrides: {},
    customPrompt: "",
    savedPrompts: [],
    appliedPack: null,
    history: [],
    memory: emptyMemory(),
    lastSystemPrompt: "",
    lastDescription: "",
    lastCommands: [],
    lastSeenAt: null,
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

function publicProfile(profile) {
  return {
    id: profile.id,
    name: profile.name,
    tagline: profile.tagline,
    model: profile.model,
    preset: profile.preset,
    overrides: { ...profile.overrides },
    hasCustomPrompt: Boolean(profile.customPrompt),
    savedPrompts: profile.savedPrompts.map((item) => ({ ...item })),
    appliedPack: profile.appliedPack
      ? {
        packId: profile.appliedPack.packId,
        packName: profile.appliedPack.packName,
        packVersion: profile.appliedPack.packVersion,
        packAuthor: profile.appliedPack.packAuthor,
        kind: profile.appliedPack.kind,
        personaId: profile.appliedPack.personaId,
        personaName: profile.appliedPack.personaName,
        presetId: profile.appliedPack.presetId,
        presetName: profile.appliedPack.presetName,
        promptCount: profile.appliedPack.promptCount,
        skillIds: [...profile.appliedPack.skillIds],
        skillCount: profile.appliedPack.skillCount,
        appliedAt: profile.appliedPack.appliedAt,
        canRevert: true
      }
      : null,
    historyCount: profile.history.length,
    memory: {
      summary: profile.memory.summary,
      turns: profile.memory.turns,
      chars: profile.memory.summary.length,
      updatedAt: profile.memory.updatedAt
    },
    commandCount: profile.lastCommands.length,
    hasPrompt: Boolean(profile.lastSystemPrompt),
    lastSeenAt: profile.lastSeenAt,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt
  };
}

/**
 * Substitui respostas antigas que ficaram com o template do prompt por uma
 * fala de recuperação. O histórico continua com o mesmo número de turnos.
 */
function sanitizedHistory(profile, { includeTest = false } = {}) {
  const fallback = fallbackReply({ systemPrompt: profile.lastSystemPrompt });
  return profile.history
    .filter((entry) => includeTest || entry.source !== "test")
    .map((entry) => (
      entry.role === "assistant" && isMetaReply(entry.content)
        ? { ...entry, content: fallback }
        : { ...entry }
    ));
}

/**
 * Versões antigas gravaram algumas taglines padrão com U+FFFD no lugar dos
 * acentos. Só corrigimos quando o restante do texto bate exatamente com a
 * tagline conhecida, para nunca sobrescrever uma tagline personalizada.
 */
function repairKnownTagline(profile, canonical) {
  if (!profile || typeof profile.tagline !== "string" || !canonical) return;
  if (!profile.tagline.includes("\uFFFD")) return;
  const missing = profile.tagline.replace(/\uFFFD+/g, "");
  const expected = String(canonical).replace(/[^\x00-\x7F]/g, "");
  if (missing === expected) profile.tagline = canonical;
}

function normalizeProfile(profile, fallback) {
  const base = fallback ?? {
    id: "npc",
    name: "NPC",
    tagline: "Personagem personalizada.",
    model: "",
    preset: "balanced",
    overrides: {},
    customPrompt: "",
    savedPrompts: [],
    appliedPack: null,
    history: [],
    memory: emptyMemory(),
    lastSystemPrompt: "",
    lastDescription: "",
    lastCommands: [],
    lastSeenAt: null,
    createdAt: now(),
    updatedAt: now()
  };
  const merged = { ...base, ...(profile && typeof profile === "object" ? profile : {}) };
  merged.id = normalizeId(merged.id || base.id);
  merged.name = String(merged.name || base.name).trim().slice(0, 80) || base.name;
  merged.tagline = String(merged.tagline || base.tagline).trim().slice(0, 160) || base.tagline;
  merged.model = String(merged.model ?? "").trim().slice(0, 200);
  merged.preset = isPreset(merged.preset) ? merged.preset : "balanced";
  merged.overrides = sanitizeOverrides(merged.overrides);
  merged.customPrompt = trimText(merged.customPrompt, PROFILE_PROMPT_LIMIT);
  merged.savedPrompts = normalizeSavedPrompts(merged.savedPrompts);
  merged.appliedPack = normalizeAppliedPack(merged.appliedPack);
  merged.memory = normalizeMemory(merged.memory);
  merged.history = Array.isArray(merged.history)
    ? merged.history
      .filter((entry) => entry && (entry.role === "user" || entry.role === "assistant") && typeof entry.content === "string")
      .slice(-MAX_HISTORY)
      .map((entry) => ({
        role: entry.role,
        content: entry.content,
        at: Number(entry.at) || now(),
        ...(entry.source === "test" ? { source: "test" } : {})
      }))
    : [];
  merged.lastSystemPrompt = String(merged.lastSystemPrompt ?? "");
  merged.lastDescription = String(merged.lastDescription ?? "");
  merged.lastCommands = Array.isArray(merged.lastCommands) ? merged.lastCommands.slice(0, 12) : [];
  merged.lastSeenAt = Number.isFinite(merged.lastSeenAt) ? merged.lastSeenAt : null;
  merged.createdAt = Number.isFinite(merged.createdAt) ? merged.createdAt : now();
  merged.updatedAt = Number.isFinite(merged.updatedAt) ? merged.updatedAt : now();
  return merged;
}

/**
 * Persistência local de perfis, configurações e histórico.
 * O arquivo é JSON para ser legível e fácil de fazer backup nesta fase.
 */
export class ProfileStore {
  constructor(dataDir, log = console) {
    this.dataDir = path.resolve(dataDir);
    this.file = path.join(this.dataDir, "profiles.json");
    this.log = log;
    this.state = this.#load();
    this.#ensureDefaults();
    this.save();
  }

  #load() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    if (!fs.existsSync(this.file)) {
      return { version: STATE_VERSION, settings: { ...DEFAULT_SETTINGS }, profiles: {} };
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.file, "utf8"));
      const version = parsed?.version === undefined ? STATE_VERSION : Number(parsed.version);
      if (Number.isFinite(version) && version > STATE_VERSION) {
        throw new ProfileStateVersionError(version);
      }
      if (!Number.isFinite(version) || version < 1) {
        throw new Error(`versão de estado inválida: ${parsed?.version}`);
      }
      return {
        version: STATE_VERSION,
        settings: { ...DEFAULT_SETTINGS, ...(parsed?.settings ?? {}) },
        profiles: parsed?.profiles && typeof parsed.profiles === "object" ? parsed.profiles : {}
      };
    } catch (error) {
      if (error instanceof ProfileStateVersionError) throw error;
      const backup = `${this.file}.corrupt-${Date.now()}`;
      try {
        fs.copyFileSync(this.file, backup);
      } catch {
        // Se nem o backup funcionar, seguimos com um estado vazio.
      }
      this.log.warn?.(`[gateway] profiles.json inválido (${error.message}); backup em ${backup}`);
      return { version: STATE_VERSION, settings: { ...DEFAULT_SETTINGS }, profiles: {} };
    }
  }

  #ensureDefaults() {
    const initialPreset = isPreset(this.state.settings?.defaultPreset)
      ? this.state.settings.defaultPreset
      : "balanced";
    for (const character of CHARACTERS) {
      const existing = this.state.profiles[character.id];
      const profile = normalizeProfile(existing, emptyProfile(character, initialPreset));
      repairKnownTagline(profile, character.tagline);
      if (profile.appliedPack?.previous) {
        repairKnownTagline(profile.appliedPack.previous, character.tagline);
      }
      this.state.profiles[character.id] = profile;
    }
    for (const [id, profile] of Object.entries(this.state.profiles)) {
      if (CHARACTER_IDS.has(id)) continue;
      this.state.profiles[id] = normalizeProfile(profile);
    }

    const settings = { ...DEFAULT_SETTINGS, ...this.state.settings };
    if (!LLM_MODES.has(settings.llmMode)) settings.llmMode = "";
    if (!isPreset(settings.defaultPreset)) settings.defaultPreset = "balanced";
    if (!UI_THEMES.includes(settings.theme)) settings.theme = "dark";
    settings.autoUpdate = settings.autoUpdate !== false;
    if (settings.language !== UI_LANGUAGE_AUTO && !UI_LANGUAGES.includes(settings.language)) {
      settings.language = UI_LANGUAGE_AUTO;
    }
    settings.ollamaKeepAlive = normalizeKeepAlive(settings.ollamaKeepAlive);
    Object.assign(settings, normalizeAutoBackupSettings(settings));
    if (typeof settings.defaultModel !== "string") settings.defaultModel = "";
    settings.openaiUrl = cleanUrl(settings.openaiUrl);
    settings.openaiModel = cleanModel(settings.openaiModel);
    settings.geminiUrl = cleanUrl(settings.geminiUrl);
    settings.geminiModel = cleanModel(settings.geminiModel);
    settings.ageNoticeAccepted = settings.ageNoticeAccepted === true;
    const noticeVersion = Math.trunc(Number(settings.ageNoticeVersion));
    settings.ageNoticeVersion = Number.isFinite(noticeVersion)
      ? Math.max(0, Math.min(AGE_NOTICE_VERSION, noticeVersion))
      : 0;
    const acceptedAt = Number(settings.ageNoticeAcceptedAt);
    settings.ageNoticeAcceptedAt = settings.ageNoticeAccepted && Number.isFinite(acceptedAt) && acceptedAt > 0
      ? acceptedAt
      : null;
    this.state.settings = settings;
  }

  save() {
    const payload = {
      version: STATE_VERSION,
      savedAt: now(),
      settings: this.state.settings,
      profiles: this.state.profiles
    };
    const json = `${JSON.stringify(payload, null, 2)}\n`;
    const tmp = `${this.file}.tmp`;
    try {
      fs.writeFileSync(tmp, json, "utf8");
      fs.renameSync(tmp, this.file);
    } catch (error) {
      try {
        fs.writeFileSync(this.file, json, "utf8");
        fs.rmSync(tmp, { force: true });
      } catch (fallbackError) {
        this.log.error?.(`[gateway] não consegui salvar ${this.file}: ${fallbackError.message}`);
      }
      this.log.warn?.(`[gateway] gravação atômica falhou, usei escrita direta: ${error.message}`);
    }
  }

  /** Estado bruto para backup. Inclui configurações e histórico completo. */
  exportRaw() {
    return {
      version: STATE_VERSION,
      savedAt: now(),
      settings: { ...this.state.settings },
      profiles: JSON.parse(JSON.stringify(this.state.profiles))
    };
  }

  /** Substitui perfis e configurações por um backup já validado. */
  importRaw(raw) {
    const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const version = source.version === undefined ? STATE_VERSION : Number(source.version);
    if (Number.isFinite(version) && version > STATE_VERSION) {
      throw new ProfileStateVersionError(version);
    }
    const incoming = source.profiles && typeof source.profiles === "object" && !Array.isArray(source.profiles)
      ? source.profiles
      : {};
    const nextProfiles = {};
    for (const [id, profile] of Object.entries(incoming).slice(0, PROFILE_IMPORT_LIMIT)) {
      if (!profile || typeof profile !== "object" || Array.isArray(profile)) continue;
      const normalized = normalizeProfile({ ...profile, id: profile.id || id });
      nextProfiles[normalized.id] = normalized;
    }
    const settings = source.settings && typeof source.settings === "object" && !Array.isArray(source.settings)
      ? source.settings
      : {};
    this.state = {
      version: STATE_VERSION,
      settings: { ...DEFAULT_SETTINGS, ...settings },
      profiles: nextProfiles
    };
    this.#ensureDefaults();
    this.save();
    return { profiles: Object.keys(this.state.profiles).length, history: this.totalHistory() };
  }

  getSettings() {
    return { ...this.state.settings };
  }

  updateSettings(patch = {}) {
    const settings = this.state.settings;
    if (typeof patch.defaultModel === "string") {
      settings.defaultModel = patch.defaultModel.trim().slice(0, 200);
    }
    if (isPreset(patch.defaultPreset)) settings.defaultPreset = patch.defaultPreset;
    if (UI_THEMES.includes(patch.theme)) settings.theme = patch.theme;
    if (typeof patch.autoUpdate === "boolean") settings.autoUpdate = patch.autoUpdate;
    if (patch.language === UI_LANGUAGE_AUTO || UI_LANGUAGES.includes(patch.language)) {
      settings.language = patch.language;
    }
    if (Object.hasOwn(patch, "ollamaKeepAlive")) {
      settings.ollamaKeepAlive = normalizeKeepAlive(patch.ollamaKeepAlive);
    }
    Object.assign(settings, normalizeAutoBackupSettings({ ...settings, ...patch }));
    if (LLM_MODES.has(patch.llmMode)) settings.llmMode = patch.llmMode;
    if (typeof patch.openaiUrl === "string") settings.openaiUrl = cleanUrl(patch.openaiUrl);
    if (typeof patch.openaiModel === "string") settings.openaiModel = cleanModel(patch.openaiModel);
    if (typeof patch.geminiUrl === "string") settings.geminiUrl = cleanUrl(patch.geminiUrl);
    if (typeof patch.geminiModel === "string") settings.geminiModel = cleanModel(patch.geminiModel);
    if (typeof patch.ttsEnabled === "boolean") settings.ttsEnabled = patch.ttsEnabled;
    if (["auto", "sapi", "piper", "none"].includes(patch.ttsEngine)) settings.ttsEngine = patch.ttsEngine;
    if (typeof patch.ttsVoice === "string") settings.ttsVoice = patch.ttsVoice.trim().slice(0, 200);
    if (typeof patch.ageNoticeAccepted === "boolean") {
      settings.ageNoticeAccepted = patch.ageNoticeAccepted;
      settings.ageNoticeAcceptedAt = patch.ageNoticeAccepted ? now() : null;
      if (!patch.ageNoticeAccepted) settings.ageNoticeVersion = 0;
    }
    if (Number.isFinite(Number(patch.ageNoticeVersion))) {
      const version = Math.trunc(Number(patch.ageNoticeVersion));
      if (version >= 0 && version <= AGE_NOTICE_VERSION) settings.ageNoticeVersion = version;
    }
    if (patch.ageNoticeAccepted === true && !Number.isFinite(Number(patch.ageNoticeVersion))) {
      settings.ageNoticeVersion = AGE_NOTICE_VERSION;
    }
    this.save();
    return this.getSettings();
  }

  list() {
    return Object.values(this.state.profiles)
      .sort((a, b) => {
        const aOrder = CHARACTER_ORDER.get(a.id) ?? 100;
        const bOrder = CHARACTER_ORDER.get(b.id) ?? 100;
        if (aOrder !== bOrder) return aOrder - bOrder;
        return a.name.localeCompare(b.name, UI_LOCALES[this.state.settings.language] ?? "pt-BR");
      })
      .map(publicProfile);
  }

  get(id) {
    const profile = this.state.profiles[normalizeId(id)];
    return profile ? publicProfile(profile) : null;
  }

  history(id) {
    const profile = this.state.profiles[normalizeId(id)];
    return profile ? sanitizedHistory(profile, { includeTest: true }) : [];
  }

  totalHistory() {
    return Object.values(this.state.profiles).reduce((total, profile) => total + profile.history.length, 0);
  }

  clearHistory(id) {
    const profile = this.state.profiles[normalizeId(id)];
    if (!profile) return false;
    profile.history = [];
    profile.memory = emptyMemory();
    profile.updatedAt = now();
    this.save();
    return true;
  }

  clearAllHistory() {
    for (const profile of Object.values(this.state.profiles)) {
      profile.history = [];
      profile.memory = emptyMemory();
      profile.updatedAt = now();
    }
    this.save();
  }

  memory(id) {
    const profile = this.state.profiles[normalizeId(id)];
    return profile ? { ...profile.memory } : null;
  }

  clearMemory(id) {
    const profile = this.state.profiles[normalizeId(id)];
    if (!profile) return false;
    profile.memory = emptyMemory();
    profile.updatedAt = now();
    this.save();
    return true;
  }

  /** Cria/atualiza o perfil correspondente ao agente e carrega o histórico nele. */
  applyToAgent(agent) {
    const profile = this.#ensureForAgent(agent);
    agent.profileId = profile.id;
    agent.model = profile.model;
    agent.preset = profile.preset;
    agent.overrides = { ...profile.overrides };
    if (profile.customPrompt) agent.systemPrompt = profile.customPrompt;
    agent.memory = profile.memory.summary;
    agent.history = sanitizedHistory(profile).map(({ role, content }) => ({ role, content }));
    return publicProfile(profile);
  }

  #ensureForAgent(agent) {
    const key = profileKeyFor(agent);
    const initialPreset = isPreset(this.state.settings?.defaultPreset)
      ? this.state.settings.defaultPreset
      : "balanced";
    let profile = this.state.profiles[key];
    if (!profile) {
      const known = CHARACTERS.find((character) => character.id === key);
      profile = normalizeProfile(
        known
          ? emptyProfile(known, initialPreset)
          : {
            ...emptyProfile({ id: key, name: agent?.name || "NPC", tagline: "Personagem personalizada." }, initialPreset),
            id: key
          }
      );
      this.state.profiles[key] = profile;
    }

    const name = String(agent?.name ?? "").trim();
    if (name && !CHARACTER_IDS.has(profile.id)) profile.name = name.slice(0, 80);
    if (typeof agent?.systemPrompt === "string" && agent.systemPrompt.trim()) {
      profile.lastSystemPrompt = agent.systemPrompt;
    }
    if (typeof agent?.description === "string" && agent.description.trim()) {
      profile.lastDescription = agent.description;
    }
    if (Array.isArray(agent?.commands) && agent.commands.length > 0) {
      profile.lastCommands = agent.commands.slice(0, 12);
    }
    profile.lastSeenAt = now();
    profile.updatedAt = now();
    return profile;
  }

  remember(agent, role, content, source = "game") {
    const key = agent?.profileId || profileKeyFor(agent);
    let profile = this.state.profiles[key];
    if (!profile) profile = this.#ensureForAgent(agent);

    const text = String(content ?? "").trim();
    if (!text) return;
    const safeText = role === "assistant" && isMetaReply(text)
      ? fallbackReply({ systemPrompt: profile.lastSystemPrompt })
      : text;
    const entry = { role, content: safeText, at: now() };
    if (source === "test") entry.source = "test";
    profile.history.push(entry);
    if (profile.history.length > MAX_HISTORY) {
      const folded = foldHistory(profile.history, profile.memory, {
        profileName: profile.name,
        keep: HISTORY_KEEP
      });
      profile.history = folded.history;
      profile.memory = folded.memory;
    }
    profile.lastSeenAt = now();
    profile.updatedAt = now();
    agent.memory = profile.memory.summary;
    agent.history = sanitizedHistory(profile, { includeTest: Boolean(agent.test) })
      .map(({ role: r, content: c }) => ({ role: r, content: c }));
    this.save();
  }

  /**
   * Prepara uma regeneração sem apagar o histórico: devolve a última mensagem
   * de teste do jogador e as mensagens que o modelo deve ver. Se a última
   * entrada for uma resposta de teste, ela fica de fora do contexto e será
   * substituída só quando a nova geração terminar.
   */
  testRegenerateContext(id) {
    const profile = this.state.profiles[normalizeId(id)];
    if (!profile || profile.history.length === 0) return null;
    const last = profile.history[profile.history.length - 1];

    if (last.role === "assistant" && last.source === "test") {
      let userIndex = -1;
      for (let index = profile.history.length - 2; index >= 0; index -= 1) {
        if (profile.history[index].role === "user") {
          userIndex = index;
          break;
        }
      }
      if (userIndex < 0) return null;
      const user = profile.history[userIndex];
      if (user.source !== "test") return null;
      return {
        target: "assistant",
        message: String(user.content).replace(/^Você:\s*/i, ""),
        history: profile.history.slice(0, -1).map(({ role, content }) => ({ role, content }))
      };
    }

    // Uma resposta interrompida deixa a mensagem do jogador como última
    // entrada; ela também pode ser regenerada.
    if (last.role === "user" && last.source === "test") {
      return {
        target: "user",
        message: String(last.content).replace(/^Você:\s*/i, ""),
        history: profile.history.map(({ role, content }) => ({ role, content }))
      };
    }

    return null;
  }

  /** Substitui a última resposta de teste, se ela ainda estiver no fim. */
  replaceLastTestReply(id, content) {
    const profile = this.state.profiles[normalizeId(id)];
    if (!profile || profile.history.length === 0) return false;
    const last = profile.history[profile.history.length - 1];
    if (last.role !== "assistant" || last.source !== "test") return false;
    const text = String(content ?? "").trim();
    if (!text) return false;
    last.content = isMetaReply(text)
      ? fallbackReply({ systemPrompt: profile.lastSystemPrompt })
      : text;
    last.at = now();
    profile.updatedAt = now();
    this.save();
    return true;
  }

  updateProfile(id, patch = {}) {
    const profile = this.state.profiles[normalizeId(id)];
    if (!profile) return null;
    if (typeof patch.model === "string") profile.model = patch.model.trim().slice(0, 200);
    if (isPreset(patch.preset)) profile.preset = patch.preset;
    if (patch.overrides && typeof patch.overrides === "object") {
      profile.overrides = sanitizeOverrides(patch.overrides);
    }
    profile.updatedAt = now();
    this.save();
    return publicProfile(profile);
  }

  /** Prompt que o agente deve usar: pacote aplicado, prompt do jogo ou vazio. */
  promptFor(id) {
    const profile = this.state.profiles[normalizeId(id)];
    if (!profile) return "";
    return profile.customPrompt || profile.lastSystemPrompt || "";
  }

  /**
   * Aplica uma persona, um preset e prompts de um pacote a um perfil.
   * O snapshot anterior fica guardado para permitir reverter; o histórico,
   * o nome do NPC e as regras do jogo não são alterados.
   */
  applyPack(id, pack, { personaId = "", presetId = "", promptIds, skillIds } = {}) {
    const profile = this.state.profiles[normalizeId(id)];
    if (!profile) return null;
    if (!pack || typeof pack !== "object") {
      throw new ProfileError("pacote inválido.", { status: 400 });
    }

    const personas = Array.isArray(pack.personas) ? pack.personas : [];
    const presets = Array.isArray(pack.presets) ? pack.presets : [];
    const prompts = Array.isArray(pack.prompts) ? pack.prompts : [];
    const skills = Array.isArray(pack.skills) ? pack.skills : [];
    const wantedPersona = trimText(personaId, 80);
    const wantedPreset = trimText(presetId, 80);
    const hasPromptSelection = Array.isArray(promptIds);
    const wantedPromptIds = new Set(
      hasPromptSelection ? promptIds.map((value) => trimText(value, 80)).filter(Boolean) : []
    );
    const hasSkillSelection = Array.isArray(skillIds);
    const wantedSkillIds = new Set(
      hasSkillSelection ? skillIds.map((value) => trimText(value, 80)).filter(Boolean) : []
    );

    const persona = wantedPersona ? personas.find((item) => item.id === wantedPersona) ?? null : null;
    const preset = wantedPreset ? presets.find((item) => item.id === wantedPreset) ?? null : null;
    const selectedPrompts = hasPromptSelection
      ? prompts.filter((item) => wantedPromptIds.has(item.id)).slice(0, SAVED_PROMPTS_LIMIT)
      : [];
    const selectedSkills = hasSkillSelection
      ? skills.filter((item) => wantedSkillIds.has(item.id)).slice(0, 20)
      : [];

    if (wantedPersona && !persona) {
      throw new ProfileError("persona não encontrada no pacote.", { status: 400 });
    }
    if (wantedPreset && !preset) {
      throw new ProfileError("preset não encontrado no pacote.", { status: 400 });
    }
    if (wantedSkillIds.size > 0 && selectedSkills.length !== wantedSkillIds.size) {
      throw new ProfileError("skill não encontrada no pacote.", { status: 400 });
    }
    if (!persona && !preset && selectedPrompts.length === 0 && selectedSkills.length === 0) {
      throw new ProfileError("escolha pelo menos uma persona, potência, prompt ou skill.", { status: 400 });
    }

    // Monta o prompt antes de alterar o perfil: se o texto combinado passar do
    // limite, nada é aplicado e o snapshot continua intacto.
    let nextPrompt = persona ? trimText(persona.systemPrompt, PROFILE_PROMPT_LIMIT) : "";
    if (selectedSkills.length > 0) {
      const base = nextPrompt
        || trimText(profile.customPrompt || profile.lastSystemPrompt, PROFILE_PROMPT_LIMIT)
        || `You are ${profile.name}. Stay in character at all times.`;
      const combined = `${base}\n\n${contentSkillBlock(selectedSkills)}`;
      if (combined.length > PROFILE_PROMPT_LIMIT) {
        throw new ProfileError(
          `o prompt combinado passa do limite de ${PROFILE_PROMPT_LIMIT} caracteres; escolha menos skills.`,
          { status: 400 }
        );
      }
      nextPrompt = combined;
    }

    // Se já havia um pacote aplicado, mantém o snapshot original para que
    // "reverter" volte ao estado anterior ao primeiro pacote, não ao anterior
    // apenas à última aplicação.
    const previous = profile.appliedPack?.previous
      ? profile.appliedPack.previous
      : {
        customPrompt: profile.customPrompt,
        tagline: profile.tagline,
        preset: profile.preset,
        overrides: { ...profile.overrides },
        savedPrompts: profile.savedPrompts.map((item) => ({ ...item }))
      };

    if (persona || selectedSkills.length > 0) {
      profile.customPrompt = nextPrompt;
      if (persona?.tagline) profile.tagline = trimText(persona.tagline, 160);
    }
    if (preset) {
      profile.preset = isPreset(preset.base) ? preset.base : "balanced";
      profile.overrides = sanitizeOverrides(preset.overrides);
    }
    if (hasPromptSelection) {
      profile.savedPrompts = selectedPrompts.map((item) => ({
        id: trimText(item.id, 80),
        title: trimText(item.title, 80),
        text: trimText(item.text, PROFILE_PROMPT_LIMIT)
      }));
    }

    profile.appliedPack = {
      packId: trimText(pack.id, 80) || "pack",
      packName: trimText(pack.name, 80) || "Pacote",
      packVersion: trimText(pack.version, 24) || "1.0.0",
      packAuthor: trimText(pack.author, 80),
      kind: trimText(pack.kind, 24) || "mixed",
      personaId: persona?.id ?? "",
      personaName: persona?.name ?? "",
      presetId: preset?.id ?? "",
      presetName: preset?.name ?? "",
      promptCount: hasPromptSelection ? profile.savedPrompts.length : 0,
      skillIds: selectedSkills.map((item) => item.id),
      skillCount: selectedSkills.length,
      appliedAt: now(),
      previous
    };
    profile.updatedAt = now();
    this.save();
    return publicProfile(profile);
  }

  /** Desfaz a aplicação do pacote e restaura o snapshot anterior. */
  revertPack(id) {
    const profile = this.state.profiles[normalizeId(id)];
    if (!profile) return null;
    const applied = profile.appliedPack;
    if (!applied?.previous) {
      throw new ProfileError("nenhum pacote aplicado a este perfil.", { status: 409 });
    }

    const previous = applied.previous;
    profile.customPrompt = previous.customPrompt;
    profile.tagline = previous.tagline;
    profile.preset = previous.preset;
    profile.overrides = { ...previous.overrides };
    profile.savedPrompts = previous.savedPrompts.map((item) => ({ ...item }));
    profile.appliedPack = null;
    profile.updatedAt = now();
    this.save();
    return publicProfile(profile);
  }

  findProfileForAgent(agent) {
    return this.state.profiles[profileKeyFor(agent)] ?? null;
  }

  /** Agente temporário para o chat de teste da interface. */
  agentForTest(id) {
    const profile = this.state.profiles[normalizeId(id)];
    if (!profile) return null;
    return {
      id: `test-${profile.id}`,
      test: true,
      name: profile.name,
      shortName: profile.name,
      description: profile.lastDescription,
      systemPrompt: profile.customPrompt || profile.lastSystemPrompt || defaultTestPrompt(profile.name, this.state.settings.language),
      commands: profile.lastCommands,
      profileId: profile.id,
      model: profile.model,
      preset: profile.preset,
      overrides: { ...profile.overrides },
      memory: profile.memory.summary,
      history: sanitizedHistory(profile, { includeTest: true }).map(({ role, content }) => ({ role, content }))
    };
  }
}
