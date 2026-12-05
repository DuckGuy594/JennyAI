const fs = require("node:fs");
const path = require("node:path");

const FILE = "app-preferences.json";

const DEFAULTS = Object.freeze({
  autoStart: false,
  closeToTray: false
});

function preferencesPath(userData) {
  return path.join(userData, FILE);
}

/** Mantém apenas as chaves conhecidas e força booleanos. */
function normalizePreferences(value = {}) {
  return {
    autoStart: value?.autoStart === true,
    closeToTray: value?.closeToTray === true
  };
}

function readPreferences(userData) {
  try {
    const parsed = JSON.parse(fs.readFileSync(preferencesPath(userData), "utf8"));
    return normalizePreferences(parsed);
  } catch {
    return { ...DEFAULTS };
  }
}

function writePreferences(userData, value = {}) {
  const normalized = normalizePreferences(value);
  fs.mkdirSync(userData, { recursive: true });
  const file = preferencesPath(userData);
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(normalized, null, 2)}\n`, "utf8");
  fs.renameSync(temporary, file);
  return normalized;
}

module.exports = {
  DEFAULTS,
  FILE,
  normalizePreferences,
  preferencesPath,
  readPreferences,
  writePreferences
};
