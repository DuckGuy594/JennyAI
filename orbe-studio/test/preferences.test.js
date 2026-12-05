import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const {
  DEFAULTS,
  FILE,
  normalizePreferences,
  preferencesPath,
  readPreferences,
  writePreferences
} = require("../app/preferences.cjs");

function tempDir(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "orbe-preferences-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test("preferências nascem desligadas e ignoram valores desconhecidos", () => {
  assert.deepEqual(normalizePreferences(), DEFAULTS);
  assert.deepEqual(normalizePreferences({ autoStart: true, closeToTray: "sim", extra: 1 }), {
    autoStart: true,
    closeToTray: false
  });
});

test("readPreferences devolve os padrões quando o arquivo não existe ou está inválido", (t) => {
  const directory = tempDir(t);
  assert.deepEqual(readPreferences(directory), DEFAULTS);

  fs.writeFileSync(path.join(directory, FILE), "{inválido");
  assert.deepEqual(readPreferences(directory), DEFAULTS);
});

test("writePreferences grava de forma atômica e readPreferences lê de volta", (t) => {
  const directory = tempDir(t);
  const saved = writePreferences(directory, { autoStart: true, closeToTray: true });
  assert.deepEqual(saved, { autoStart: true, closeToTray: true });
  assert.deepEqual(readPreferences(directory), saved);
  assert.equal(path.basename(preferencesPath(directory)), FILE);
  assert.equal(fs.existsSync(`${preferencesPath(directory)}.tmp`), false);

  const disabled = writePreferences(directory, { autoStart: false });
  assert.deepEqual(disabled, { autoStart: false, closeToTray: false });
  assert.deepEqual(readPreferences(directory), disabled);
});
