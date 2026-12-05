import { validatePack } from "./packs.js";
import { BACKUP_SCHEMA_VERSION, PROFILE_STATE_VERSION } from "./formats.js";

export { BACKUP_SCHEMA_VERSION };
export const BACKUP_FORMAT = "orbe-backup";
export const BACKUP_MAX_BYTES = 64 * 1024 * 1024;
export const BACKUP_MAX_PROFILES = 200;
export const BACKUP_MAX_PACKS = 200;
export const BACKUP_SECTIONS = Object.freeze(["profiles", "history", "settings", "packs"]);

/** Sem seleção explícita, restaura tudo (compatível com a API antiga). */
export function normalizeRestoreSections(input) {
  if (input === undefined || input === null) {
    return { profiles: true, history: true, settings: true, packs: true };
  }
  const source = typeof input === "object" && !Array.isArray(input) ? input : {};
  return {
    profiles: source.profiles === true,
    history: source.history === true,
    settings: source.settings === true,
    packs: source.packs === true
  };
}

export function hasRestoreSections(sections) {
  return BACKUP_SECTIONS.some((section) => sections?.[section] === true);
}

/** Resumo seguro para a prévia: contagens e nomes, sem histórico nem prompts. */
export function summarizeBackup(backup) {
  const profileState = backup?.profiles && typeof backup.profiles === "object" ? backup.profiles : {};
  const profiles = profileState.profiles
    && typeof profileState.profiles === "object"
    && !Array.isArray(profileState.profiles)
    ? profileState.profiles
    : {};
  const settings = profileState.settings
    && typeof profileState.settings === "object"
    && !Array.isArray(profileState.settings)
    ? profileState.settings
    : {};
  const entries = Object.entries(profiles);
  const packs = Array.isArray(backup?.packs) ? backup.packs : [];
  return {
    createdAt: backup?.createdAt ?? null,
    appVersion: String(backup?.appVersion ?? ""),
    profiles: entries.length,
    history: entries.reduce(
      (total, [, profile]) => total + (Array.isArray(profile?.history) ? profile.history.length : 0),
      0
    ),
    packs: packs.length,
    settings: Object.keys(settings).length,
    hasSettings: Object.keys(settings).length > 0,
    profileList: entries.slice(0, 50).map(([id, profile]) => ({
      id: String(profile?.id || id).slice(0, 80),
      name: String(profile?.name || id).slice(0, 80),
      history: Array.isArray(profile?.history) ? profile.history.length : 0
    })),
    packList: packs.slice(0, 50).map((pack) => ({
      id: String(pack?.id ?? "").slice(0, 80),
      name: String(pack?.name ?? pack?.id ?? "").slice(0, 80),
      version: String(pack?.version ?? "").slice(0, 40)
    }))
  };
}

/**
 * Monta o estado que será entregue ao ProfileStore conforme as seções
 * escolhidas. "profiles" cobre identidade, prompt, preset e memória;
 * "history" cobre apenas as mensagens. Sem "profiles", o histórico é aplicado
 * somente aos perfis que já existem no estado atual.
 */
export function mergeBackupForRestore(current, incoming, sections) {
  const selected = normalizeRestoreSections(sections);
  const currentState = current && typeof current === "object" ? current : {};
  const incomingState = incoming && typeof incoming === "object" ? incoming : {};
  const currentProfiles = currentState.profiles && typeof currentState.profiles === "object"
    ? currentState.profiles
    : {};
  const incomingProfiles = incomingState.profiles && typeof incomingState.profiles === "object"
    ? incomingState.profiles
    : {};
  const warnings = [];
  const nextProfiles = {};

  if (selected.profiles) {
    for (const [id, profile] of Object.entries(incomingProfiles)) {
      if (!profile || typeof profile !== "object" || Array.isArray(profile)) continue;
      const next = JSON.parse(JSON.stringify(profile));
      if (!selected.history) {
        const previous = currentProfiles[id];
        next.history = previous && Array.isArray(previous.history)
          ? JSON.parse(JSON.stringify(previous.history))
          : [];
      }
      nextProfiles[id] = next;
    }
  } else {
    for (const [id, profile] of Object.entries(currentProfiles)) {
      if (!profile || typeof profile !== "object" || Array.isArray(profile)) continue;
      const next = JSON.parse(JSON.stringify(profile));
      if (selected.history) {
        const source = incomingProfiles[id];
        if (source && Array.isArray(source.history)) {
          next.history = JSON.parse(JSON.stringify(source.history));
        } else {
          warnings.push(`o backup não tem histórico para ${id}`);
        }
      }
      nextProfiles[id] = next;
    }
    if (selected.history) {
      const skipped = Object.keys(incomingProfiles).filter((id) => !Object.hasOwn(currentProfiles, id));
      if (skipped.length) {
        warnings.push(`${skipped.length} perfil(es) do backup não existem no estado atual; histórico ignorado`);
      }
    }
  }

  const settings = selected.settings
    ? JSON.parse(JSON.stringify(
      incomingState.settings && typeof incomingState.settings === "object" ? incomingState.settings : {}
    ))
    : JSON.parse(JSON.stringify(
      currentState.settings && typeof currentState.settings === "object" ? currentState.settings : {}
    ));

  return {
    state: {
      version: currentState.version,
      savedAt: currentState.savedAt,
      settings,
      profiles: nextProfiles
    },
    warnings,
    sections: selected
  };
}

function addError(errors, pathName, message) {
  errors.push({ path: pathName, message });
}

function countHistory(profiles) {
  return Object.values(profiles ?? {}).reduce((total, profile) => (
    total + (Array.isArray(profile?.history) ? profile.history.length : 0)
  ), 0);
}

/** Monta o arquivo de backup. Chaves de API nunca entram aqui. */
export function createBackup({ appVersion = "", profiles, packs, now = Date.now() }) {
  const profileState = profiles && typeof profiles === "object" && !Array.isArray(profiles)
    ? profiles
    : { profiles: {}, settings: {} };
  const packList = Array.isArray(packs) ? packs : [];
  return {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    createdAt: new Date(now).toISOString(),
    appVersion: String(appVersion ?? "").slice(0, 40),
    summary: {
      profiles: Object.keys(profileState.profiles ?? {}).length,
      packs: packList.length,
      history: countHistory(profileState.profiles)
    },
    profiles: profileState,
    packs: packList
  };
}

/**
 * Valida um backup antes de tocar nos dados atuais. Pacotes passam pelo mesmo
 * validador do formato .orbe; perfis são normalizados depois pelo ProfileStore.
 */
export function validateBackup(input, { now = Date.now() } = {}) {
  const errors = [];
  const warnings = [];
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};

  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    addError(errors, "", "o backup precisa ser um objeto JSON");
  }
  if (source.format !== BACKUP_FORMAT) {
    addError(errors, "format", `use "${BACKUP_FORMAT}"`);
  }
  const schemaVersion = Number(source.schemaVersion);
  if (schemaVersion !== BACKUP_SCHEMA_VERSION) {
    addError(
      errors,
      "schemaVersion",
      schemaVersion > BACKUP_SCHEMA_VERSION
        ? `o backup usa o formato ${schemaVersion}; esta versão entende até ${BACKUP_SCHEMA_VERSION}. Atualize o Orbe Studio.`
        : `use ${BACKUP_SCHEMA_VERSION}`
    );
  }

  const rawProfiles = source.profiles;
  if (!rawProfiles || typeof rawProfiles !== "object" || Array.isArray(rawProfiles)) {
    addError(errors, "profiles", "obrigatório");
  } else {
    const profileVersion = rawProfiles.version === undefined ? PROFILE_STATE_VERSION : Number(rawProfiles.version);
    if (Number.isFinite(profileVersion) && profileVersion > PROFILE_STATE_VERSION) {
      addError(
        errors,
        "profiles.version",
        `o backup usa perfis no formato ${profileVersion}; esta versão entende até ${PROFILE_STATE_VERSION}. Atualize o Orbe Studio.`
      );
    }
    if (rawProfiles.settings !== undefined
        && (rawProfiles.settings === null || typeof rawProfiles.settings !== "object" || Array.isArray(rawProfiles.settings))) {
      addError(errors, "profiles.settings", "precisa ser um objeto");
    }
    if (!rawProfiles.profiles || typeof rawProfiles.profiles !== "object" || Array.isArray(rawProfiles.profiles)) {
      addError(errors, "profiles.profiles", "precisa ser um objeto");
    } else {
      const entries = Object.entries(rawProfiles.profiles);
      if (entries.length > BACKUP_MAX_PROFILES) {
        addError(errors, "profiles.profiles", `máximo de ${BACKUP_MAX_PROFILES} perfis`);
      }
      for (const [id, profile] of entries.slice(0, BACKUP_MAX_PROFILES)) {
        if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
          addError(errors, `profiles.profiles.${id}`, "precisa ser um objeto");
        }
      }
    }
  }

  const packs = [];
  if (!Array.isArray(source.packs)) {
    addError(errors, "packs", "precisa ser uma lista");
  } else {
    if (source.packs.length > BACKUP_MAX_PACKS) {
      addError(errors, "packs", `máximo de ${BACKUP_MAX_PACKS} pacotes`);
    }
    const seen = new Set();
    for (const [index, pack] of source.packs.slice(0, BACKUP_MAX_PACKS).entries()) {
      const result = validatePack(pack, { requireFormat: true, now });
      if (!result.ok) {
        for (const error of result.errors) {
          addError(errors, `packs[${index}].${error.path}`.replace(/\.$/, ""), error.message);
        }
      } else {
        if (seen.has(result.pack.id)) {
          addError(errors, `packs[${index}].id`, "id repetido");
        } else {
          seen.add(result.pack.id);
          packs.push(result.pack);
        }
      }
      for (const warning of result.warnings) {
        warnings.push(`packs[${index}]: ${warning}`);
      }
    }
  }

  const date = source.createdAt ? new Date(source.createdAt) : new Date(now);
  const createdAt = Number.isNaN(date.getTime()) ? new Date(now).toISOString() : date.toISOString();
  const backup = {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    createdAt,
    appVersion: String(source.appVersion ?? "").slice(0, 40),
    profiles: rawProfiles,
    packs
  };

  return { ok: errors.length === 0, errors, warnings, backup };
}
