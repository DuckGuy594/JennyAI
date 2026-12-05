import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { validatePack } from "./packs.js";

export const COMMUNITY_FORMAT = "orbe-community-submission";
export const COMMUNITY_SCHEMA_VERSION = 1;
export const COMMUNITY_NOTICE_VERSION = 1;
export const COMMUNITY_NOTES_MIN = 20;
export const COMMUNITY_NOTES_MAX = 1200;
export const COMMUNITY_LIMIT = 40;

const SUBMISSION_ID = /^sub_[a-z0-9_]+$/;
const DECLARATION_KEYS = Object.freeze(["ownership", "responsibility", "sfw"]);

const DECLARATION_ERRORS = Object.freeze({
  ownership: "Confirme que o conteúdo é seu ou que você tem permissão para compartilhá-lo.",
  responsibility: "Confirme que você assume responsabilidade pelo que publica.",
  sfw: "Confirme que o envio é SFW e não contém dados pessoais, chaves ou conversas."
});

export class CommunityError extends Error {
  constructor(message, { code = "invalid", status = 400, details = [] } = {}) {
    super(message);
    this.name = "CommunityError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

function text(value) {
  return String(value ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function normalizeNotes(value) {
  return text(value);
}

function declarationErrors(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return DECLARATION_KEYS
    .filter((key) => source[key] !== true)
    .map((key) => ({ path: `declarations.${key}`, message: DECLARATION_ERRORS[key] }));
}

function packSummary(pack) {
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
    counts: {
      personas: pack.personas.length,
      prompts: pack.prompts.length,
      skills: pack.skills.length,
      presets: pack.presets.length,
      media: pack.media.length
    }
  };
}

/*
 * Aviso local, não bloqueante: o envio continua válido, mas a interface e a
 * curadoria mostram o que pode ser um dado pessoal ou segredo. Os padrões são
 * conservadores para evitar transformar texto normal em falso positivo.
 */
const SENSITIVE_PATTERNS = Object.freeze([
  { code: "email", pattern: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i },
  { code: "windowsPath", pattern: /\b[A-Za-z]:\\Users\\[^\\\s]+/i },
  {
    code: "apiKey",
    pattern: /\b(?:sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|gsk_[A-Za-z0-9]{30,}|nvapi-[A-Za-z0-9_-]{20,}|xai-[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9]{30,})\b/
  },
  { code: "privateKey", pattern: /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----|-----BEGIN PGP PRIVATE KEY BLOCK-----/ },
  { code: "token", pattern: /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/i },
  {
    code: "secret",
    pattern: /\b(?:api[_-]?key|access[_-]?token|client[_-]?secret|password)\s*[=:]\s*["']?[A-Za-z0-9._~+/=-]{16,}/i
  },
  { code: "webhook", pattern: /https:\/\/(?:discord|discordapp)\.com\/api\/webhooks\/\S+/i }
]);

function packText(pack) {
  const values = [
    pack?.name,
    pack?.author,
    pack?.description,
    pack?.license,
    ...(pack?.tags ?? [])
  ];
  for (const persona of pack?.personas ?? []) {
    values.push(persona.name, persona.tagline, persona.description, persona.systemPrompt, persona.greeting);
  }
  for (const prompt of pack?.prompts ?? []) {
    values.push(prompt.title, prompt.text, ...(prompt.tags ?? []));
  }
  for (const skill of pack?.skills ?? []) {
    values.push(skill.name, skill.description, skill.instruction, ...(skill.tags ?? []));
  }
  for (const preset of pack?.presets ?? []) {
    values.push(preset.name);
  }
  return values.filter((value) => typeof value === "string" && value).join("\n");
}

export function findSensitiveData(record) {
  const haystack = `${record.notes ?? ""}\n${packText(record.pack)}`;
  return SENSITIVE_PATTERNS
    .filter(({ pattern }) => pattern.test(haystack))
    .map(({ code }) => code);
}

export function communitySummary(record) {
  return {
    id: record.id,
    createdAt: record.createdAt,
    noticeVersion: record.noticeVersion,
    notes: record.notes,
    pack: packSummary(record.pack),
    warnings: findSensitiveData(record)
  };
}

/**
 * Valida um envio da comunidade. O pacote embutido passa pelo mesmo
 * validatePack da biblioteca; os campos desconhecidos são descartados.
 */
export function validateCommunitySubmission(input, { now = Date.now() } = {}) {
  const errors = [];
  const warnings = [];
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};

  if (input !== undefined && (input === null || typeof input !== "object" || Array.isArray(input))) {
    errors.push({ path: "", message: "o envio precisa ser um objeto JSON" });
  }

  if (source.format !== COMMUNITY_FORMAT) {
    errors.push({ path: "format", message: `use "${COMMUNITY_FORMAT}"` });
  }

  if (source.schemaVersion !== COMMUNITY_SCHEMA_VERSION) {
    const version = Number(source.schemaVersion);
    errors.push({
      path: "schemaVersion",
      message: version > COMMUNITY_SCHEMA_VERSION
        ? "este envio foi criado por uma versão mais nova do Orbe Studio; atualize o aplicativo"
        : `schemaVersion deve ser ${COMMUNITY_SCHEMA_VERSION}`
    });
  }

  const id = String(source.id ?? "");
  if (!SUBMISSION_ID.test(id)) {
    errors.push({ path: "id", message: "id de envio inválido" });
  }

  const createdAt = Number(source.createdAt);
  if (!Number.isFinite(createdAt) || createdAt <= 0 || createdAt > now + 60_000) {
    errors.push({ path: "createdAt", message: "data de criação inválida" });
  }

  if (source.noticeVersion !== COMMUNITY_NOTICE_VERSION) {
    errors.push({
      path: "noticeVersion",
      message: `aceite o aviso de responsabilidade versão ${COMMUNITY_NOTICE_VERSION}`
    });
  }

  const notes = normalizeNotes(source.notes);
  if (notes.length < COMMUNITY_NOTES_MIN) {
    errors.push({ path: "notes", message: `escreva pelo menos ${COMMUNITY_NOTES_MIN} caracteres para a curadoria` });
  } else if (notes.length > COMMUNITY_NOTES_MAX) {
    errors.push({ path: "notes", message: `use no máximo ${COMMUNITY_NOTES_MAX} caracteres` });
  }

  errors.push(...declarationErrors(source.declarations));

  const packResult = validatePack(source.pack, { requireFormat: true, now });
  if (!packResult.ok) {
    errors.push(...packResult.errors.map((error) => ({
      path: error.path ? `pack.${error.path}` : "pack",
      message: error.message
    })));
  }
  warnings.push(...packResult.warnings.map((warning) => `pack: ${warning}`));

  if (errors.length > 0) {
    return { ok: false, errors, warnings };
  }

  return {
    ok: true,
    errors,
    warnings,
    submission: {
      format: COMMUNITY_FORMAT,
      schemaVersion: COMMUNITY_SCHEMA_VERSION,
      noticeVersion: COMMUNITY_NOTICE_VERSION,
      id,
      createdAt,
      notes,
      declarations: {
        ownership: true,
        responsibility: true,
        sfw: true
      },
      pack: packResult.pack
    }
  };
}

/**
 * Histórico local de envios preparados. Nada é enviado automaticamente:
 * cada arquivo fica em data/community/submissions até o usuário exportar,
 * publicar manualmente ou excluir. O histórico não entra no backup para não
 * alterar o schema congelado.
 */
export class CommunityStore {
  constructor(dataDir, log = console, { limit = COMMUNITY_LIMIT } = {}) {
    this.dataDir = path.resolve(dataDir);
    this.dir = path.join(this.dataDir, "community", "submissions");
    this.log = log;
    this.limit = Math.max(1, Number(limit) || COMMUNITY_LIMIT);
    fs.mkdirSync(this.dir, { recursive: true });
  }

  #file(id) {
    const value = String(id ?? "");
    if (!SUBMISSION_ID.test(value)) {
      throw new CommunityError("Envio não encontrado.", { code: "not_found", status: 404 });
    }
    return path.join(this.dir, `${value}.json`);
  }

  #read(file) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      const result = validateCommunitySubmission(parsed);
      if (!result.ok) {
        this.log.warn?.(`[community] envio inválido ignorado: ${path.basename(file)}`);
        return null;
      }
      if (`${result.submission.id}.json` !== path.basename(file)) {
        this.log.warn?.(`[community] id não corresponde ao arquivo: ${path.basename(file)}`);
        return null;
      }
      return result.submission;
    } catch (error) {
      this.log.warn?.(`[community] não consegui ler ${path.basename(file)}: ${error.message}`);
      return null;
    }
  }

  #count() {
    try {
      return fs.readdirSync(this.dir).filter((file) => file.endsWith(".json")).length;
    } catch {
      return 0;
    }
  }

  create({ pack, notes, declarations, noticeVersion = COMMUNITY_NOTICE_VERSION } = {}) {
    if (this.#count() >= this.limit) {
      throw new CommunityError(
        `Limite de ${this.limit} envios preparados. Exclua um envio antigo para continuar.`,
        { code: "limit", status: 409 }
      );
    }

    const now = Date.now();
    const id = `sub_${now.toString(36)}_${crypto.randomBytes(5).toString("hex")}`;
    const candidate = {
      format: COMMUNITY_FORMAT,
      schemaVersion: COMMUNITY_SCHEMA_VERSION,
      noticeVersion,
      id,
      createdAt: now,
      notes: normalizeNotes(notes),
      declarations: declarations && typeof declarations === "object" ? {
        ownership: declarations.ownership === true,
        responsibility: declarations.responsibility === true,
        sfw: declarations.sfw === true
      } : {},
      pack
    };

    const result = validateCommunitySubmission(candidate, { now });
    if (!result.ok) {
      throw new CommunityError("Envio inválido.", {
        code: "invalid",
        status: 400,
        details: result.errors
      });
    }

    const file = this.#file(result.submission.id);
    const json = `${JSON.stringify(result.submission, null, 2)}\n`;
    const temporary = `${file}.tmp`;
    fs.writeFileSync(temporary, json, "utf8");
    fs.renameSync(temporary, file);
    return communitySummary(result.submission);
  }

  list() {
    let files = [];
    try {
      files = fs.readdirSync(this.dir).filter((file) => file.endsWith(".json"));
    } catch (error) {
      this.log.warn?.(`[community] não consegui listar ${this.dir}: ${error.message}`);
      return [];
    }
    return files
      .map((file) => this.#read(path.join(this.dir, file)))
      .filter(Boolean)
      .sort((left, right) => right.createdAt - left.createdAt)
      .map(communitySummary);
  }

  get(id) {
    const file = this.#file(id);
    if (!fs.existsSync(file)) return null;
    return this.#read(file);
  }

  remove(id) {
    const file = this.#file(id);
    if (!fs.existsSync(file)) return false;
    fs.rmSync(file, { force: true });
    return true;
  }

  exportSubmission(id) {
    const submission = this.get(id);
    if (!submission) {
      throw new CommunityError("Envio não encontrado.", { code: "not_found", status: 404 });
    }
    return `${JSON.stringify(submission, null, 2)}\n`;
  }

  exportPack(id) {
    const submission = this.get(id);
    if (!submission) {
      throw new CommunityError("Envio não encontrado.", { code: "not_found", status: 404 });
    }
    return `${JSON.stringify(submission.pack, null, 2)}\n`;
  }

  stats() {
    const submissions = this.list();
    return {
      prepared: submissions.length,
      limit: this.limit
    };
  }
}
