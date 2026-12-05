import fsp from "node:fs/promises";
import path from "node:path";

import { BACKUP_MAX_BYTES, createBackup } from "./backup.js";

/**
 * Backups automáticos locais.
 *
 * Os arquivos ficam em <dataDir>/backups, nunca incluem chaves de API e são
 * rotacionados por quantidade. A gravação é atômica para não deixar um JSON
 * pela metade se o app for fechado no meio.
 */
export const AUTO_BACKUP_PREFIX = "auto-backup-";
export const AUTO_BACKUP_DEFAULTS = Object.freeze({
  autoBackupEnabled: true,
  autoBackupHours: 24,
  autoBackupKeep: 7
});
export const AUTO_BACKUP_MIN_HOURS = 1;
export const AUTO_BACKUP_MAX_HOURS = 168;
export const AUTO_BACKUP_MIN_KEEP = 1;
export const AUTO_BACKUP_MAX_KEEP = 30;

const NAME_PATTERN = /^auto-backup-(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z\.json$/;

function clampInt(value, min, max, fallback) {
  const number = Math.trunc(Number(value));
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

export function normalizeAutoBackupSettings(input = {}) {
  return {
    autoBackupEnabled: input?.autoBackupEnabled !== false,
    autoBackupHours: clampInt(
      input?.autoBackupHours,
      AUTO_BACKUP_MIN_HOURS,
      AUTO_BACKUP_MAX_HOURS,
      AUTO_BACKUP_DEFAULTS.autoBackupHours
    ),
    autoBackupKeep: clampInt(
      input?.autoBackupKeep,
      AUTO_BACKUP_MIN_KEEP,
      AUTO_BACKUP_MAX_KEEP,
      AUTO_BACKUP_DEFAULTS.autoBackupKeep
    )
  };
}

/** Nome ordenável e legível, sem caracteres proibidos no Windows. */
export function autoBackupName(now = Date.now()) {
  return `${AUTO_BACKUP_PREFIX}${new Date(now).toISOString().replace(/[:.]/g, "-")}.json`;
}

/** Extrai o instante do nome; devolve 0 para arquivos que não são nossos. */
export function autoBackupCreatedAt(name) {
  const match = NAME_PATTERN.exec(String(name ?? ""));
  if (!match) return 0;
  const [, year, month, day, hour, minute, second, millisecond] = match;
  const value = Date.parse(`${year}-${month}-${day}T${hour}:${minute}:${second}.${millisecond}Z`);
  return Number.isFinite(value) ? value : 0;
}

export class AutoBackupStore {
  constructor(dataDir, { appVersion = "", log = console, now = () => Date.now() } = {}) {
    this.dataDir = dataDir;
    this.directory = path.join(dataDir, "backups");
    this.appVersion = appVersion;
    this.log = log;
    this.now = now;
    this.queue = Promise.resolve();
  }

  async list() {
    let entries;
    try {
      entries = await fsp.readdir(this.directory, { withFileTypes: true });
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw error;
    }

    const files = [];
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const createdAtMs = autoBackupCreatedAt(entry.name);
      if (!createdAtMs) continue;
      const fullPath = path.join(this.directory, entry.name);
      let stat;
      try {
        stat = await fsp.stat(fullPath);
      } catch {
        continue;
      }
      files.push({
        name: entry.name,
        size: stat.size,
        createdAt: new Date(createdAtMs).toISOString(),
        createdAtMs
      });
    }

    return files.sort((a, b) => b.createdAtMs - a.createdAtMs || b.name.localeCompare(a.name));
  }

  async status(settings = {}) {
    const prefs = normalizeAutoBackupSettings(settings);
    const files = await this.list();
    const latest = files[0] ?? null;
    return {
      enabled: prefs.autoBackupEnabled,
      intervalHours: prefs.autoBackupHours,
      keep: prefs.autoBackupKeep,
      directory: this.directory,
      count: files.length,
      lastBackupAt: latest?.createdAt ?? null,
      lastBackupName: latest?.name ?? "",
      files
    };
  }

  /** Serializa execuções para o timer e o botão manual não competirem. */
  run(options = {}) {
    const next = this.queue.then(() => this.#run(options));
    this.queue = next.catch(() => {});
    return next;
  }

  async #run({ profiles, packs, settings = {}, force = false } = {}) {
    const prefs = normalizeAutoBackupSettings(settings);
    if (!prefs.autoBackupEnabled && !force) {
      return { created: false, reason: "disabled", status: await this.status(prefs) };
    }

    const files = await this.list();
    const latest = files[0];
    const now = this.now();
    const intervalMs = prefs.autoBackupHours * 60 * 60 * 1000;
    if (!force && latest && now - latest.createdAtMs < intervalMs) {
      return { created: false, reason: "interval", status: await this.status(prefs) };
    }

    const backup = createBackup({
      appVersion: this.appVersion,
      profiles,
      packs,
      now
    });
    const payload = `${JSON.stringify(backup, null, 2)}\n`;
    if (Buffer.byteLength(payload) > BACKUP_MAX_BYTES) {
      throw new Error(`o backup passou de ${Math.round(BACKUP_MAX_BYTES / (1024 * 1024))} MB`);
    }

    await fsp.mkdir(this.directory, { recursive: true });
    let createdAt = now;
    let name = autoBackupName(createdAt);
    for (let attempt = 0; attempt < 1000; attempt += 1) {
      try {
        await fsp.access(path.join(this.directory, name));
        createdAt += 1;
        name = autoBackupName(createdAt);
      } catch {
        break;
      }
    }

    const fullPath = path.join(this.directory, name);
    const temporary = path.join(this.directory, `.${name}.tmp`);
    await fsp.writeFile(temporary, payload, "utf8");
    await fsp.rename(temporary, fullPath);

    const removed = await this.#rotate(prefs.autoBackupKeep);
    this.log?.info?.(`[gateway] backup automático criado: ${name}`);
    return {
      created: true,
      file: name,
      size: Buffer.byteLength(payload),
      removed,
      status: await this.status(prefs)
    };
  }

  async #rotate(keep) {
    const files = await this.list();
    const removed = [];
    for (const file of files.slice(keep)) {
      try {
        await fsp.unlink(path.join(this.directory, file.name));
        removed.push(file.name);
      } catch (error) {
        if (error.code !== "ENOENT") {
          this.log?.warn?.(`[gateway] não consegui remover backup antigo ${file.name}: ${error.message}`);
        }
      }
    }
    return removed;
  }
}
