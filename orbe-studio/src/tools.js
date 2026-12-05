import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { PACK_EXTENSION, PACK_FORMAT, PACK_SCHEMA_VERSION, PackError, validatePack } from "./packs.js";

export const TOOLS_FORMAT = "orbe-tools";
export const TOOLS_SCHEMA_VERSION = 1;

const LIMITS = Object.freeze({
  entries: 200,
  file: 120
});

const COVER_DATA = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/;

/**
 * Erro do catálogo Orbe Tools. Estende PackError para reaproveitar o
 * tratamento de erros da API de pacotes.
 */
export class ToolsError extends PackError {
  constructor(message, options = {}) {
    super(message, options);
    this.name = "ToolsError";
  }
}

function parseVersion(value) {
  return String(value ?? "")
    .split(/[.+-]/)
    .slice(0, 3)
    .map((part) => {
      const number = Number.parseInt(part, 10);
      return Number.isFinite(number) ? number : 0;
    });
}

/** Compara versões simples no formato 1.2.3. Retorna -1, 0 ou 1. */
export function compareVersions(left, right) {
  const a = parseVersion(left);
  const b = parseVersion(right);
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] < b[index] ? -1 : 1;
  }
  return 0;
}

function readDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function safeCatalogFile(dir, filename) {
  const name = String(filename ?? "").trim().replace(/\\/g, "/");
  if (!name || name.length > LIMITS.file || name.startsWith("/") || name.includes("\0")) return null;
  if (!name.endsWith(PACK_EXTENSION)) return null;
  const file = path.resolve(dir, name);
  if (!file.startsWith(dir + path.sep)) return null;
  return file;
}

function readManifest(dir, log) {
  const file = path.join(dir, "catalog.json");
  let source;
  try {
    source = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    throw new ToolsError("não consegui ler o catálogo do Orbe Tools.", {
      code: "catalog",
      status: 500,
      details: { file: "catalog.json", message: error.message }
    });
  }

  if (!source || typeof source !== "object" || Array.isArray(source)) {
    throw new ToolsError("o catálogo do Orbe Tools precisa ser um objeto JSON.", {
      code: "catalog",
      status: 500
    });
  }
  if (source.format !== TOOLS_FORMAT) {
    throw new ToolsError(`o catálogo precisa usar format "${TOOLS_FORMAT}".`, {
      code: "catalog",
      status: 500
    });
  }
  if (Number(source.schemaVersion) !== TOOLS_SCHEMA_VERSION) {
    throw new ToolsError(`o catálogo precisa usar schemaVersion ${TOOLS_SCHEMA_VERSION}.`, {
      code: "catalog",
      status: 500
    });
  }
  if (!Array.isArray(source.packs)) {
    throw new ToolsError("o catálogo precisa ter uma lista packs.", {
      code: "catalog",
      status: 500
    });
  }
  if (source.packs.length > LIMITS.entries) {
    log.warn?.(`[tools] catálogo com mais de ${LIMITS.entries} pacotes; os extras foram ignorados.`);
  }

  const packs = [];
  const seenFiles = new Set();
  for (const [index, item] of source.packs.slice(0, LIMITS.entries).entries()) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      log.warn?.(`[tools] entrada ${index} inválida no catálogo.`);
      continue;
    }
    const file = String(item.file ?? "").trim();
    const id = String(item.id ?? "").trim();
    if (!safeCatalogFile(dir, file)) {
      log.warn?.(`[tools] arquivo inválido no catálogo: ${file || "(vazio)"}.`);
      continue;
    }
    if (seenFiles.has(file)) {
      log.warn?.(`[tools] arquivo repetido no catálogo: ${file}.`);
      continue;
    }
    seenFiles.add(file);
    packs.push({ file, id, featured: Boolean(item.featured) });
  }

  return {
    updatedAt: readDate(source.updatedAt),
    packs
  };
}

function decodeCover(data) {
  const match = COVER_DATA.exec(String(data ?? ""));
  if (!match) return null;
  try {
    const buffer = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
    if (!buffer.length) return null;
    return { type: match[1], buffer };
  } catch {
    return null;
  }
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
    cover: pack.cover ? `/api/tools/${encodeURIComponent(pack.id)}/cover` : "",
    counts: {
      personas: pack.personas.length,
      prompts: pack.prompts.length,
      skills: pack.skills.length,
      presets: pack.presets.length,
      media: pack.media.length
    },
    contents: {
      personas: pack.personas.map((persona) => persona.name),
      prompts: pack.prompts.map((prompt) => prompt.title),
      skills: pack.skills.map((skill) => skill.name),
      presets: pack.presets.map((preset) => preset.name)
    },
    createdAt: pack.createdAt,
    updatedAt: pack.updatedAt
  };
}

/**
 * Catálogo local e curado do Orbe Tools. O catálogo é um JSON que aponta para
 * arquivos .orbe embutidos no aplicativo; nada é baixado da rede e nenhum
 * conteúdo do pacote é executado.
 */
export class ToolCatalog {
  constructor(catalogDir, { packStore = null, log = console } = {}) {
    this.dir = path.resolve(catalogDir);
    this.packStore = packStore;
    this.log = log;
  }

  #entries() {
    const manifest = readManifest(this.dir, this.log);
    const entries = [];
    const seenIds = new Set();

    for (const item of manifest.packs) {
      const file = safeCatalogFile(this.dir, item.file);
      if (!file) continue;
      let bytes;
      let parsed;
      try {
        bytes = fs.readFileSync(file);
        parsed = JSON.parse(bytes.toString("utf8"));
      } catch (error) {
        this.log.warn?.(`[tools] não consegui ler ${item.file}: ${error.message}`);
        continue;
      }

      const result = validatePack(parsed, { requireFormat: true });
      if (!result.ok) {
        this.log.warn?.(`[tools] pacote inválido ignorado: ${item.file}`);
        continue;
      }
      const pack = result.pack;
      if (item.id && item.id !== pack.id) {
        this.log.warn?.(`[tools] id do catálogo não confere em ${item.file}.`);
        continue;
      }
      if (seenIds.has(pack.id)) {
        this.log.warn?.(`[tools] pacote repetido no catálogo: ${pack.id}.`);
        continue;
      }
      seenIds.add(pack.id);
      entries.push({
        pack,
        file: path.basename(file),
        bytes: bytes.length,
        sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
        featured: item.featured
      });
    }

    return { manifest, entries };
  }

  list() {
    const { manifest, entries } = this.#entries();
    const packs = entries.map((entry) => {
      const installed = this.packStore?.get(entry.pack.id) ?? null;
      const comparison = installed ? compareVersions(entry.pack.version, installed.version) : 0;
      return {
        ...packSummary(entry.pack),
        file: entry.file,
        bytes: entry.bytes,
        sha256: entry.sha256,
        featured: entry.featured,
        installed: Boolean(installed),
        installedVersion: installed?.version ?? "",
        updateAvailable: Boolean(installed) && comparison > 0,
        installedNewer: Boolean(installed) && comparison < 0
      };
    });

    const stats = packs.reduce((total, pack) => ({
      available: total.available + 1,
      installed: total.installed + (pack.installed ? 1 : 0),
      updates: total.updates + (pack.updateAvailable ? 1 : 0),
      personas: total.personas + pack.counts.personas,
      prompts: total.prompts + pack.counts.prompts,
      skills: total.skills + pack.counts.skills,
      presets: total.presets + pack.counts.presets
    }), { available: 0, installed: 0, updates: 0, personas: 0, prompts: 0, skills: 0, presets: 0 });

    return {
      format: TOOLS_FORMAT,
      schemaVersion: TOOLS_SCHEMA_VERSION,
      updatedAt: manifest.updatedAt,
      packs,
      stats
    };
  }

  get(id) {
    const wanted = String(id ?? "").trim();
    if (!wanted) return null;
    return this.#entries().entries.find((entry) => entry.pack.id === wanted) ?? null;
  }

  cover(id) {
    const entry = this.get(id);
    if (!entry || !entry.pack.cover) return null;
    const media = entry.pack.media.find((item) => item.id === entry.pack.cover);
    if (!media) return null;
    return decodeCover(media.data);
  }

  install(id, { replace = false } = {}) {
    if (!this.packStore) {
      throw new ToolsError("a biblioteca local de pacotes não está disponível.", {
        code: "catalog",
        status: 500
      });
    }
    const entry = this.get(id);
    if (!entry) {
      throw new ToolsError("pacote do catálogo não encontrado.", {
        code: "not_found",
        status: 404
      });
    }
    return this.packStore.import(entry.pack, { replace });
  }
}

export const TOOLS_PACK_FORMAT = PACK_FORMAT;
export const TOOLS_PACK_SCHEMA_VERSION = PACK_SCHEMA_VERSION;
