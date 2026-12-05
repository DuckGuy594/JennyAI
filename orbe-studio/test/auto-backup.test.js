import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  AUTO_BACKUP_DEFAULTS,
  AutoBackupStore,
  autoBackupCreatedAt,
  autoBackupName,
  normalizeAutoBackupSettings
} from "../src/auto-backup.js";

const silentLog = { info() {}, warn() {}, error() {} };

function setup(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "orbe-auto-backup-"));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  return dataDir;
}

function profileState() {
  return {
    settings: { theme: "dark" },
    profiles: {
      jenny: {
        id: "jenny",
        name: "Jenny",
        history: [{ role: "user", content: "Oi" }]
      }
    }
  };
}

test("normaliza frequência e retenção do backup automático", () => {
  assert.deepEqual(normalizeAutoBackupSettings({}), AUTO_BACKUP_DEFAULTS);
  assert.deepEqual(normalizeAutoBackupSettings({
    autoBackupEnabled: false,
    autoBackupHours: 999,
    autoBackupKeep: 0
  }), {
    autoBackupEnabled: false,
    autoBackupHours: 168,
    autoBackupKeep: 1
  });
  assert.deepEqual(normalizeAutoBackupSettings({
    autoBackupEnabled: true,
    autoBackupHours: "12",
    autoBackupKeep: "14"
  }), {
    autoBackupEnabled: true,
    autoBackupHours: 12,
    autoBackupKeep: 14
  });
});

test("nome do backup é ordenável e devolve o instante original", () => {
  const now = Date.parse("2026-12-04T12:34:56.789Z");
  const name = autoBackupName(now);
  assert.equal(name, "auto-backup-2026-12-04T12-34-56-789Z.json");
  assert.equal(autoBackupCreatedAt(name), now);
  assert.equal(autoBackupCreatedAt("pre-restore-2026-12-04T12-34-56-789Z.json"), 0);
});

test("cria backup sem chaves e respeita o intervalo", async (t) => {
  const dataDir = setup(t);
  let now = Date.parse("2026-12-04T00:00:00.000Z");
  const store = new AutoBackupStore(dataDir, {
    appVersion: "0.15.0",
    log: silentLog,
    now: () => now
  });
  const settings = { autoBackupEnabled: true, autoBackupHours: 24, autoBackupKeep: 7 };

  const first = await store.run({ profiles: profileState(), packs: [], settings });
  assert.equal(first.created, true);
  assert.equal(first.status.count, 1);
  assert.equal(first.status.lastBackupAt, new Date(now).toISOString());

  const raw = fs.readFileSync(path.join(dataDir, "backups", first.file), "utf8");
  const payload = JSON.parse(raw);
  assert.equal(payload.format, "orbe-backup");
  assert.equal(payload.appVersion, "0.15.0");
  assert.equal(payload.profiles.profiles.jenny.name, "Jenny");
  assert.equal("secrets" in payload, false);

  now += 60 * 60 * 1000;
  const skipped = await store.run({ profiles: profileState(), packs: [], settings });
  assert.equal(skipped.created, false);
  assert.equal(skipped.reason, "interval");
  assert.equal(skipped.status.count, 1);

  now += 24 * 60 * 60 * 1000;
  const second = await store.run({ profiles: profileState(), packs: [], settings });
  assert.equal(second.created, true);
  assert.equal(second.status.count, 2);

  const forced = await store.run({ profiles: profileState(), packs: [], settings, force: true });
  assert.equal(forced.created, true);
  assert.equal(forced.status.count, 3);
});

test("rotaciona os backups antigos e não cria quando desativado", async (t) => {
  const dataDir = setup(t);
  let now = Date.parse("2026-12-04T00:00:00.000Z");
  const store = new AutoBackupStore(dataDir, { log: silentLog, now: () => now });
  const settings = { autoBackupEnabled: true, autoBackupHours: 1, autoBackupKeep: 3 };

  const disabled = await store.run({
    profiles: profileState(),
    packs: [],
    settings: { ...settings, autoBackupEnabled: false }
  });
  assert.equal(disabled.created, false);
  assert.equal(disabled.reason, "disabled");
  assert.equal((await store.list()).length, 0);

  const created = [];
  for (let index = 0; index < 5; index += 1) {
    now += 60 * 60 * 1000;
    const result = await store.run({ profiles: profileState(), packs: [], settings });
    assert.equal(result.created, true);
    created.push(result.file);
  }

  const files = await store.list();
  assert.equal(files.length, 3);
  assert.deepEqual(files.map((file) => file.name), [created[4], created[3], created[2]]);
  assert.equal(files.some((file) => file.name === created[0]), false);
  assert.equal(files.some((file) => file.name === created[1]), false);

  const status = await store.status(settings);
  assert.equal(status.enabled, true);
  assert.equal(status.intervalHours, 1);
  assert.equal(status.keep, 3);
  assert.equal(status.count, 3);
  assert.equal(status.lastBackupName, created[4]);
});
