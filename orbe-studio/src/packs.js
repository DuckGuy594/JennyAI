import fs from "node:fs";
import path from "node:path";

import { PACK_SCHEMA_VERSION, PACK_SCHEMA_VERSIONS } from "./formats.js";
import { isPreset, sanitizeOverrides } from "./presets.js";

export { PACK_SCHEMA_VERSION, PACK_SCHEMA_VERSIONS };
export const PACK_FORMAT = "orbe-pack";
export const PACK_EXTENSION = ".orbe";

export const PACK_LANGUAGES = Object.freeze(["pt_br", "en", "es", "ru", "multi"]);
export const PACK_KINDS = Object.freeze(["mixed", "persona", "prompt", "style", "preset"]);
export const PACK_MEDIA_TYPES = Object.freeze([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif"
]);

const PACK_IMPORT_LIMIT = 200;

const LIMITS = Object.freeze({
  id: 80,
  name: 80,
  version: 24,
  author: 80,
  description: 2000,
  license: 80,
  tag: 24,
  tags: 8,
  personaName: 60,
  tagline: 120,
  personaDescription: 2000,
  systemPrompt: 8000,
  greeting: 500,
  promptTitle: 80,
  promptText: 8000,
  skillName: 60,
  skillDescription: 500,
  skillInstruction: 4000,
  presetName: 60,
  mediaName: 100,
  personas: 30,
  prompts: 50,
  skills: 20,
  presets: 20,
  media: 10,
  coverBytes: 256 * 1024,
  mediaBytes: 1536 * 1024,
  totalMediaBytes: 3 * 1024 * 1024
});

const KNOWN_PACK_KEYS = new Set([
  "format",
  "schemaVersion",
  "id",
  "name",
  "version",
  "author",
  "description",
  "license",
  "language",
  "kind",
  "tags",
  "createdAt",
  "updatedAt",
  "cover",
  "personas",
  "prompts",
  "skills",
  "presets",
  "media"
]);

const KNOWN_PERSONA_KEYS = new Set(["id", "name", "tagline", "description", "systemPrompt", "greeting"]);
const KNOWN_PROMPT_KEYS = new Set(["id", "title", "text", "tags", "language"]);
const KNOWN_SKILL_KEYS = new Set(["id", "name", "description", "instruction", "tags", "language"]);
const KNOWN_PRESET_KEYS = new Set(["id", "name", "base", "overrides"]);
const KNOWN_MEDIA_KEYS = new Set(["id", "name", "type", "data"]);

export class PackError extends Error {
  constructor(message, { code = "invalid", status = 400, details = null } = {}) {
    super(message);
    this.name = "PackError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function slugify(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, LIMITS.id);
}

function addError(errors, pathName, message) {
  errors.push({ path: pathName, message });
}

function readText(value, max, pathName, errors, { required = false, fallback = "" } = {}) {
  const text = String(value ?? "").trim();
  if (!text) {
    if (required) addError(errors, pathName, "obrigatório");
    return fallback;
  }
  if (text.length > max) {
    addError(errors, pathName, `máximo de ${max} caracteres`);
    return text.slice(0, max);
  }
  return text;
}

function readTags(value, pathName, errors) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    addError(errors, pathName, "precisa ser uma lista");
    return [];
  }
  const tags = [];
  const seen = new Set();
  for (const item of value.slice(0, LIMITS.tags)) {
    const tag = readText(item, LIMITS.tag, pathName, errors);
    if (!tag) continue;
    const key = tag.toLocaleLowerCase("pt-BR");
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  if (value.length > LIMITS.tags) {
    addError(errors, pathName, `máximo de ${LIMITS.tags} tags`);
  }
  return tags;
}

function readLanguage(value, pathName, errors, fallback = "multi") {
  if (value === undefined || value === null || value === "") return fallback;
  const language = String(value).trim().toLowerCase();
  if (!PACK_LANGUAGES.includes(language)) {
    addError(errors, pathName, `idioma inválido; use ${PACK_LANGUAGES.join(", ")}`);
    return fallback;
  }
  return language;
}

function readKind(value, pathName, errors, fallback = "mixed") {
  if (value === undefined || value === null || value === "") return fallback;
  const kind = String(value).trim().toLowerCase();
  if (!PACK_KINDS.includes(kind)) {
    addError(errors, pathName, `tipo inválido; use ${PACK_KINDS.join(", ")}`);
    return fallback;
  }
  return kind;
}

function readDate(value, fallback) {
  if (!value) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date.toISOString();
}

function decodeMedia(data) {
  const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/.exec(String(data ?? ""));
  if (!match) return null;
  const type = match[1];
  const base64 = match[2].replace(/\s+/g, "");
  let buffer;
  try {
    buffer = Buffer.from(base64, "base64");
  } catch {
    return null;
  }
  if (!buffer.length) return null;
  return { type, buffer };
}

function hasImageSignature(type, buffer) {
  if (type === "image/png") {
    return buffer.length > 8
      && buffer[0] === 0x89
      && buffer.toString("ascii", 1, 4) === "PNG";
  }
  if (type === "image/jpeg") {
    return buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (type === "image/gif") {
    const header = buffer.toString("ascii", 0, 6);
    return header === "GIF87a" || header === "GIF89a";
  }
  if (type === "image/webp") {
    return buffer.length > 12
      && buffer.toString("ascii", 0, 4) === "RIFF"
      && buffer.toString("ascii", 8, 12) === "WEBP";
  }
  return false;
}

function readMedia(value, errors, warnings) {
  if (!Array.isArray(value)) {
    if (value !== undefined && value !== null) addError(errors, "media", "precisa ser uma lista");
    return [];
  }
  const media = [];
  const seen = new Set();
  let totalBytes = 0;

  for (const [index, item] of value.slice(0, LIMITS.media).entries()) {
    const pathName = `media[${index}]`;
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      addError(errors, pathName, "precisa ser um objeto");
      continue;
    }
    for (const key of Object.keys(item)) {
      if (!KNOWN_MEDIA_KEYS.has(key)) warnings.push(`Campo desconhecido ignorado: ${pathName}.${key}.`);
    }
    const name = readText(item.name, LIMITS.mediaName, `${pathName}.name`, errors, { required: true });
    const id = slugify(item.id || name) || `media-${index + 1}`;
    if (seen.has(id)) {
      addError(errors, `${pathName}.id`, "id repetido");
      continue;
    }
    seen.add(id);

    const decoded = decodeMedia(item.data);
    if (!decoded) {
      addError(errors, `${pathName}.data`, "imagem embutida inválida; use PNG, JPEG, WEBP ou GIF em data URI");
      continue;
    }
    if (!PACK_MEDIA_TYPES.includes(decoded.type)) {
      addError(errors, `${pathName}.type`, "tipo de imagem não permitido");
      continue;
    }
    if (item.type && String(item.type) !== decoded.type) {
      addError(errors, `${pathName}.type`, "o tipo não corresponde à imagem");
      continue;
    }
    if (!hasImageSignature(decoded.type, decoded.buffer)) {
      addError(errors, `${pathName}.data`, "o conteúdo não parece ser uma imagem válida");
      continue;
    }
    if (decoded.buffer.length > LIMITS.mediaBytes) {
      addError(errors, `${pathName}.data`, "imagem maior que 1,5 MB");
      continue;
    }
    totalBytes += decoded.buffer.length;
    if (totalBytes > LIMITS.totalMediaBytes) {
      addError(errors, "media", "o pacote passou de 3 MB em imagens");
      break;
    }

    media.push({
      id,
      name: name || `${id}.png`,
      type: decoded.type,
      data: `data:${decoded.type};base64,${decoded.buffer.toString("base64")}`
    });
  }

  if (value.length > LIMITS.media) {
    addError(errors, "media", `máximo de ${LIMITS.media} imagens`);
  }
  return media;
}

function readPersonas(value, errors, warnings) {
  if (!Array.isArray(value)) {
    if (value !== undefined && value !== null) addError(errors, "personas", "precisa ser uma lista");
    return [];
  }
  const personas = [];
  const seen = new Set();
  for (const [index, item] of value.slice(0, LIMITS.personas).entries()) {
    const pathName = `personas[${index}]`;
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      addError(errors, pathName, "precisa ser um objeto");
      continue;
    }
    for (const key of Object.keys(item)) {
      if (!KNOWN_PERSONA_KEYS.has(key)) warnings.push(`Campo desconhecido ignorado: ${pathName}.${key}.`);
    }
    const name = readText(item.name, LIMITS.personaName, `${pathName}.name`, errors, { required: true });
    const id = slugify(item.id || name) || `persona-${index + 1}`;
    if (seen.has(id)) {
      addError(errors, `${pathName}.id`, "id repetido");
      continue;
    }
    seen.add(id);

    personas.push({
      id,
      name: name || `Persona ${index + 1}`,
      tagline: readText(item.tagline, LIMITS.tagline, `${pathName}.tagline`, errors),
      description: readText(item.description, LIMITS.personaDescription, `${pathName}.description`, errors),
      systemPrompt: readText(item.systemPrompt, LIMITS.systemPrompt, `${pathName}.systemPrompt`, errors, { required: true }),
      greeting: readText(item.greeting, LIMITS.greeting, `${pathName}.greeting`, errors)
    });
  }
  if (value.length > LIMITS.personas) {
    addError(errors, "personas", `máximo de ${LIMITS.personas} personas`);
  }
  return personas;
}

function readPrompts(value, errors, warnings) {
  if (!Array.isArray(value)) {
    if (value !== undefined && value !== null) addError(errors, "prompts", "precisa ser uma lista");
    return [];
  }
  const prompts = [];
  const seen = new Set();
  for (const [index, item] of value.slice(0, LIMITS.prompts).entries()) {
    const pathName = `prompts[${index}]`;
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      addError(errors, pathName, "precisa ser um objeto");
      continue;
    }
    for (const key of Object.keys(item)) {
      if (!KNOWN_PROMPT_KEYS.has(key)) warnings.push(`Campo desconhecido ignorado: ${pathName}.${key}.`);
    }
    const title = readText(item.title, LIMITS.promptTitle, `${pathName}.title`, errors, { required: true });
    const id = slugify(item.id || title) || `prompt-${index + 1}`;
    if (seen.has(id)) {
      addError(errors, `${pathName}.id`, "id repetido");
      continue;
    }
    seen.add(id);

    prompts.push({
      id,
      title: title || `Prompt ${index + 1}`,
      text: readText(item.text, LIMITS.promptText, `${pathName}.text`, errors, { required: true }),
      tags: readTags(item.tags, `${pathName}.tags`, errors),
      language: readLanguage(item.language, `${pathName}.language`, errors)
    });
  }
  if (value.length > LIMITS.prompts) {
    addError(errors, "prompts", `máximo de ${LIMITS.prompts} prompts`);
  }
  return prompts;
}

function readSkills(value, errors, warnings) {
  if (!Array.isArray(value)) {
    if (value !== undefined && value !== null) addError(errors, "skills", "precisa ser uma lista");
    return [];
  }
  const skills = [];
  const seen = new Set();
  for (const [index, item] of value.slice(0, LIMITS.skills).entries()) {
    const pathName = `skills[${index}]`;
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      addError(errors, pathName, "precisa ser um objeto");
      continue;
    }
    for (const key of Object.keys(item)) {
      if (!KNOWN_SKILL_KEYS.has(key)) warnings.push(`Campo desconhecido ignorado: ${pathName}.${key}.`);
    }
    const name = readText(item.name, LIMITS.skillName, `${pathName}.name`, errors, { required: true });
    const id = slugify(item.id || name) || `skill-${index + 1}`;
    if (seen.has(id)) {
      addError(errors, `${pathName}.id`, "id repetido");
      continue;
    }
    seen.add(id);

    skills.push({
      id,
      name: name || `Skill ${index + 1}`,
      description: readText(item.description, LIMITS.skillDescription, `${pathName}.description`, errors),
      instruction: readText(item.instruction, LIMITS.skillInstruction, `${pathName}.instruction`, errors, { required: true }),
      tags: readTags(item.tags, `${pathName}.tags`, errors),
      language: readLanguage(item.language, `${pathName}.language`, errors)
    });
  }
  if (value.length > LIMITS.skills) {
    addError(errors, "skills", `máximo de ${LIMITS.skills} skills`);
  }
  return skills;
}

function readPresets(value, errors, warnings) {
  if (!Array.isArray(value)) {
    if (value !== undefined && value !== null) addError(errors, "presets", "precisa ser uma lista");
    return [];
  }
  const presets = [];
  const seen = new Set();
  for (const [index, item] of value.slice(0, LIMITS.presets).entries()) {
    const pathName = `presets[${index}]`;
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      addError(errors, pathName, "precisa ser um objeto");
      continue;
    }
    for (const key of Object.keys(item)) {
      if (!KNOWN_PRESET_KEYS.has(key)) warnings.push(`Campo desconhecido ignorado: ${pathName}.${key}.`);
    }
    const name = readText(item.name, LIMITS.presetName, `${pathName}.name`, errors, { required: true });
    const id = slugify(item.id || name) || `preset-${index + 1}`;
    if (seen.has(id)) {
      addError(errors, `${pathName}.id`, "id repetido");
      continue;
    }
    seen.add(id);

    const base = isPreset(item.base) ? item.base : "balanced";
    if (item.base !== undefined && !isPreset(item.base)) {
      addError(errors, `${pathName}.base`, "preset base inválido");
    }
    presets.push({
      id,
      name: name || `Preset ${index + 1}`,
      base,
      overrides: sanitizeOverrides(item.overrides)
    });
  }
  if (value.length > LIMITS.presets) {
    addError(errors, "presets", `máximo de ${LIMITS.presets} presets`);
  }
  return presets;
}

/**
 * Valida e normaliza um pacote .orbe. Só campos conhecidos são copiados:
 * nenhum conteúdo do arquivo é executado e nenhuma propriedade arbitrária
 * chega ao restante do aplicativo.
 */
export function validatePack(input, { now = Date.now(), requireFormat = false } = {}) {
  const errors = [];
  const warnings = [];
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};

  if (input !== undefined && (input === null || typeof input !== "object" || Array.isArray(input))) {
    addError(errors, "", "o pacote precisa ser um objeto JSON");
  }

  for (const key of Object.keys(source)) {
    if (!KNOWN_PACK_KEYS.has(key)) warnings.push(`Campo desconhecido ignorado: ${key}.`);
  }

  if (source.format !== undefined && source.format !== PACK_FORMAT) {
    addError(errors, "format", `use "${PACK_FORMAT}"`);
  } else if (source.format === undefined && requireFormat) {
    addError(errors, "format", "obrigatório em arquivos .orbe");
  }

  const packSchemaVersion = Number(source.schemaVersion);
  if (
    source.schemaVersion !== undefined
    && !PACK_SCHEMA_VERSIONS.includes(packSchemaVersion)
  ) {
    addError(
      errors,
      "schemaVersion",
      packSchemaVersion > PACK_SCHEMA_VERSION
        ? `o pacote usa o formato ${packSchemaVersion}; esta versão entende até ${PACK_SCHEMA_VERSION}. Atualize o Orbe Studio.`
        : `use ${PACK_SCHEMA_VERSIONS.join(" ou ")}`
    );
  } else if (source.schemaVersion === undefined && requireFormat) {
    addError(errors, "schemaVersion", "obrigatório em arquivos .orbe");
  }

  const name = readText(source.name, LIMITS.name, "name", errors, { required: true });
  const id = slugify(source.id || name);
  if (!id) addError(errors, "id", "não consegui gerar um id; informe um nome ou id válido");

  const version = readText(source.version, LIMITS.version, "version", errors, { fallback: "1.0.0" }) || "1.0.0";
  if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) {
    warnings.push("A versão não está no formato 1.0.0; o pacote continua válido.");
  }

  const author = readText(source.author, LIMITS.author, "author", errors, { fallback: "Anônimo" }) || "Anônimo";
  if (!String(source.author ?? "").trim()) warnings.push("Autor não informado; usando Anônimo.");

  const license = readText(source.license, LIMITS.license, "license", errors);
  if (!license) warnings.push("Licença não informada. Considere adicionar uma antes de compartilhar.");

  const media = readMedia(source.media, errors, warnings);
  let cover = String(source.cover ?? "").trim();
  if (cover && !media.some((item) => item.id === cover)) {
    addError(errors, "cover", "a capa precisa apontar para uma imagem da lista media");
    cover = "";
  }
  const coverItem = cover ? media.find((item) => item.id === cover) : null;
  if (coverItem) {
    const decoded = decodeMedia(coverItem.data);
    if (decoded && decoded.buffer.length > LIMITS.coverBytes) {
      addError(errors, "cover", "a capa precisa ter no máximo 256 KB");
    }
  }

  const personas = readPersonas(source.personas, errors, warnings);
  const prompts = readPrompts(source.prompts, errors, warnings);
  const skills = readSkills(source.skills, errors, warnings);
  const presets = readPresets(source.presets, errors, warnings);

  if (personas.length + prompts.length + skills.length + presets.length === 0) {
    addError(errors, "content", "o pacote precisa ter pelo menos uma persona, prompt, skill ou preset");
  }

  const createdAt = readDate(source.createdAt, new Date(now).toISOString());
  const pack = {
    format: PACK_FORMAT,
    schemaVersion: PACK_SCHEMA_VERSION,
    id,
    name,
    version,
    author,
    description: readText(source.description, LIMITS.description, "description", errors),
    license,
    language: readLanguage(source.language, "language", errors),
    kind: readKind(source.kind, "kind", errors),
    tags: readTags(source.tags, "tags", errors),
    createdAt,
    updatedAt: new Date(now).toISOString(),
    cover: coverItem ? cover : "",
    personas,
    prompts,
    skills,
    presets,
    media
  };

  return { ok: errors.length === 0, errors, warnings, pack };
}

function summary(pack) {
  const cover = pack.cover
    ? pack.media.find((item) => item.id === pack.cover)?.data ?? ""
    : "";
  return {
    id: pack.id,
    name: pack.name,
    version: pack.version,
    author: pack.author,
    description: pack.description,
    license: pack.license,
    language: pack.language,
    kind: pack.kind,
    tags: [...pack.tags],
    cover,
    counts: {
      personas: pack.personas.length,
      prompts: pack.prompts.length,
      skills: pack.skills.length,
      presets: pack.presets.length,
      media: pack.media.length
    },
    createdAt: pack.createdAt,
    updatedAt: pack.updatedAt
  };
}

/**
 * Biblioteca local de pacotes .orbe. Cada pacote fica em um arquivo JSON
 * separado dentro de data/packs, o que facilita backup, exportação e remoção.
 */
export class PackStore {
  constructor(dataDir, log = console) {
    this.dataDir = path.resolve(dataDir);
    this.dir = path.join(this.dataDir, "packs");
    this.log = log;
    fs.mkdirSync(this.dir, { recursive: true });
  }

  #file(id) {
    const safe = slugify(id);
    if (!safe) throw new PackError("id de pacote inválido", { status: 400 });
    return path.join(this.dir, `${safe}${PACK_EXTENSION}`);
  }

  #read(file) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      const result = validatePack(parsed, { requireFormat: true });
      if (!result.ok) {
        this.log.warn?.(`[packs] pacote inválido ignorado: ${path.basename(file)}`);
        return null;
      }
      return result.pack;
    } catch (error) {
      this.log.warn?.(`[packs] não consegui ler ${path.basename(file)}: ${error.message}`);
      return null;
    }
  }

  list() {
    let files = [];
    try {
      files = fs.readdirSync(this.dir).filter((file) => file.endsWith(PACK_EXTENSION));
    } catch (error) {
      this.log.warn?.(`[packs] não consegui listar ${this.dir}: ${error.message}`);
      return [];
    }
    return files
      .map((file) => this.#read(path.join(this.dir, file)))
      .filter(Boolean)
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
      .map(summary);
  }

  get(id) {
    const file = this.#file(id);
    if (!fs.existsSync(file)) return null;
    return this.#read(file);
  }

  save(input, { replace = false, requireFormat = false } = {}) {
    const existing = input?.id ? this.get(input.id) : null;
    const result = validatePack(
      {
        ...input,
        ...(existing && !input.createdAt ? { createdAt: existing.createdAt } : {})
      },
      { requireFormat }
    );
    if (!result.ok) {
      throw new PackError("Pacote inválido.", {
        code: "invalid",
        status: 400,
        details: result.errors
      });
    }

    const file = this.#file(result.pack.id);
    if (!replace && fs.existsSync(file)) {
      throw new PackError("Já existe um pacote com este id.", { code: "exists", status: 409 });
    }

    const json = `${JSON.stringify(result.pack, null, 2)}\n`;
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, json, "utf8");
    fs.renameSync(tmp, file);
    return result.pack;
  }

  update(id, input) {
    const existing = this.get(id);
    if (!existing) throw new PackError("Pacote não encontrado.", { code: "not_found", status: 404 });
    return this.save(
      {
        ...input,
        id: existing.id,
        createdAt: existing.createdAt
      },
      { replace: true, requireFormat: false }
    );
  }

  remove(id) {
    const file = this.#file(id);
    if (!fs.existsSync(file)) return false;
    fs.rmSync(file, { force: true });
    return true;
  }

  import(input, { replace = false } = {}) {
    return this.save(input, { replace, requireFormat: true });
  }

  export(id) {
    const pack = this.get(id);
    if (!pack) throw new PackError("Pacote não encontrado.", { code: "not_found", status: 404 });
    return `${JSON.stringify(pack, null, 2)}\n`;
  }

  /** Todos os pacotes completos, para o backup. */
  exportAll() {
    let files = [];
    try {
      files = fs.readdirSync(this.dir).filter((file) => file.endsWith(PACK_EXTENSION));
    } catch (error) {
      this.log.warn?.(`[packs] não consegui listar ${this.dir}: ${error.message}`);
      return [];
    }
    return files
      .map((file) => this.#read(path.join(this.dir, file)))
      .filter(Boolean);
  }

  /**
   * Substitui a biblioteca inteira por um backup já validado. Os arquivos são
   * gravados em uma pasta temporária e só então trocados, para não deixar a
   * biblioteca pela metade se algo falhar.
   */
  replaceAll(input) {
    if (!Array.isArray(input)) {
      throw new PackError("packs precisa ser uma lista.", { status: 400 });
    }
    if (input.length > PACK_IMPORT_LIMIT) {
      throw new PackError(`máximo de ${PACK_IMPORT_LIMIT} pacotes no backup.`, { status: 400 });
    }

    const validated = [];
    const seen = new Set();
    for (const [index, item] of input.entries()) {
      const result = validatePack(item, { requireFormat: true });
      if (!result.ok) {
        throw new PackError(`Pacote ${index + 1} inválido.`, {
          code: "invalid",
          status: 400,
          details: result.errors
        });
      }
      if (seen.has(result.pack.id)) {
        throw new PackError(`Pacote repetido no backup: ${result.pack.id}.`, { status: 400 });
      }
      seen.add(result.pack.id);
      validated.push(result.pack);
    }

    const stamp = `${process.pid}-${Date.now()}`;
    const tempDir = path.join(this.dataDir, `packs.restore-${stamp}`);
    const previousDir = path.join(this.dataDir, `packs.previous-${stamp}`);
    fs.mkdirSync(tempDir, { recursive: true });
    try {
      for (const pack of validated) {
        fs.writeFileSync(
          path.join(tempDir, `${pack.id}${PACK_EXTENSION}`),
          `${JSON.stringify(pack, null, 2)}\n`,
          "utf8"
        );
      }

      let movedPrevious = false;
      if (fs.existsSync(this.dir)) {
        fs.renameSync(this.dir, previousDir);
        movedPrevious = true;
      }
      try {
        fs.renameSync(tempDir, this.dir);
      } catch (error) {
        if (movedPrevious) fs.renameSync(previousDir, this.dir);
        throw error;
      }
      if (movedPrevious) fs.rmSync(previousDir, { recursive: true, force: true });
    } catch (error) {
      fs.rmSync(tempDir, { recursive: true, force: true });
      throw error;
    }

    return { packs: validated.length };
  }

  stats() {
    const packs = this.list();
    return packs.reduce((total, pack) => ({
      packs: total.packs + 1,
      personas: total.personas + pack.counts.personas,
      prompts: total.prompts + pack.counts.prompts,
      skills: total.skills + pack.counts.skills,
      presets: total.presets + pack.counts.presets,
      media: total.media + pack.counts.media
    }), { packs: 0, personas: 0, prompts: 0, skills: 0, presets: 0, media: 0 });
  }
}
