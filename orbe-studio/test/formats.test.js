import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  BACKUP_SCHEMA_VERSION,
  createBackup,
  validateBackup
} from "../src/backup.js";
import { validatePack } from "../src/packs.js";
import {
  ProfileStateVersionError,
  ProfileStore,
  STATE_VERSION
} from "../src/profiles.js";

const silentLog = { info() {}, warn() {}, error() {}, log() {} };

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "orbe-formats-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function profileState(overrides = {}) {
  return {
    version: STATE_VERSION,
    settings: { language: "pt_br" },
    profiles: {
      jenny: {
        id: "jenny",
        name: "Jenny",
        tagline: "Curiosa.",
        history: []
      }
    },
    ...overrides
  };
}

test("perfis de formato futuro são recusados sem regravar o arquivo", (t) => {
  const dataDir = tempDir(t);
  const file = path.join(dataDir, "profiles.json");
  const raw = `${JSON.stringify(profileState({ version: STATE_VERSION + 1 }), null, 2)}\n`;
  fs.writeFileSync(file, raw, "utf8");

  assert.throws(
    () => new ProfileStore(dataDir, silentLog),
    (error) => error instanceof ProfileStateVersionError && error.code === "profile_state_newer"
  );
  assert.equal(fs.readFileSync(file, "utf8"), raw);
  assert.deepEqual(fs.readdirSync(dataDir), ["profiles.json"]);
});

test("importRaw também recusa um estado de perfis mais novo", (t) => {
  const dataDir = tempDir(t);
  const store = new ProfileStore(dataDir, silentLog);
  const before = store.exportRaw();

  assert.throws(
    () => store.importRaw({ ...before, version: STATE_VERSION + 1 }),
    ProfileStateVersionError
  );
  assert.deepEqual(store.exportRaw().profiles, before.profiles);
});

test("backup de formato futuro explica que é preciso atualizar o app", () => {
  const backup = createBackup({
    appVersion: "1.0.0",
    profiles: profileState(),
    packs: []
  });
  assert.equal(validateBackup(backup).ok, true);

  const future = validateBackup({ ...backup, schemaVersion: BACKUP_SCHEMA_VERSION + 1 });
  assert.equal(future.ok, false);
  assert.ok(future.errors.some((error) => (
    error.path === "schemaVersion" && /formato/.test(error.message) && /Atualize/.test(error.message)
  )));

  const futureProfiles = validateBackup({
    ...backup,
    profiles: { ...backup.profiles, version: STATE_VERSION + 1 }
  });
  assert.equal(futureProfiles.ok, false);
  assert.ok(futureProfiles.errors.some((error) => error.path === "profiles.version"));
});

test("pacote .orbe de formato futuro é recusado com mensagem clara", () => {
  const pack = {
    format: "orbe-pack",
    schemaVersion: 3,
    id: "future",
    name: "Future",
    version: "1.0.0",
    author: "DuckGuy594",
    description: "Pacote de teste.",
    license: "CC-BY-4.0",
    language: "pt_br",
    tags: ["teste"],
    personas: [
      {
        name: "Future",
        tagline: "Teste.",
        description: "Persona de teste.",
        systemPrompt: "Você é Future.",
        greeting: "Oi!"
      }
    ]
  };
  const result = validatePack(pack);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => (
    error.path === "schemaVersion" && /formato 3/.test(error.message) && /Atualize/.test(error.message)
  )));
});

test("preferência de atualização automática nasce ligada e persiste", (t) => {
  const dataDir = tempDir(t);
  const store = new ProfileStore(dataDir, silentLog);
  assert.equal(store.getSettings().autoUpdate, true);

  store.updateSettings({ autoUpdate: false });
  assert.equal(store.getSettings().autoUpdate, false);

  const reopened = new ProfileStore(dataDir, silentLog);
  assert.equal(reopened.getSettings().autoUpdate, false);

  reopened.updateSettings({ autoUpdate: true });
  assert.equal(new ProfileStore(dataDir, silentLog).getSettings().autoUpdate, true);
});
