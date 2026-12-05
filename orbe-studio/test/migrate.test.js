import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { migrateLegacyData } from "../src/migrate.js";

function tempRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "orbe-migrate-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function makeOldData(root) {
  const oldUserData = path.join(root, "JennyAI Local");
  const oldData = path.join(oldUserData, "data");
  fs.mkdirSync(oldData, { recursive: true });
  fs.writeFileSync(path.join(oldData, "profiles.json"), '{"profiles":[]}\n');
  fs.writeFileSync(path.join(oldData, "secrets.json"), "{}\n");
  fs.writeFileSync(path.join(oldUserData, "window-state.json"), '{"width":1200}\n');
  return { oldUserData, oldData };
}

test("migra dados antigos para a pasta do Orbe Studio", (t) => {
  const root = tempRoot(t);
  const { oldUserData, oldData } = makeOldData(root);
  const newUserData = path.join(root, "Orbe Studio");
  const logs = [];

  const result = migrateLegacyData({
    oldUserData,
    newUserData,
    logger: { info: (message) => logs.push(message), error: (message) => logs.push(message) }
  });

  assert.equal(result.migrated, true);
  assert.equal(result.dataDir, path.join(newUserData, "data"));
  assert.equal(
    fs.readFileSync(path.join(newUserData, "data", "profiles.json"), "utf8"),
    fs.readFileSync(path.join(oldData, "profiles.json"), "utf8")
  );
  assert.equal(fs.existsSync(path.join(newUserData, "data", "secrets.json")), true);
  assert.equal(
    fs.readFileSync(path.join(newUserData, "window-state.json"), "utf8"),
    '{"width":1200}\n'
  );
  assert.equal(logs.length, 1);
});

test("não sobrescreve dados já existentes na pasta nova", (t) => {
  const root = tempRoot(t);
  const { oldUserData } = makeOldData(root);
  const newUserData = path.join(root, "Orbe Studio");
  const newData = path.join(newUserData, "data");
  fs.mkdirSync(newData, { recursive: true });
  fs.writeFileSync(path.join(newData, "profiles.json"), '{"profiles":["nova"]}\n');

  const result = migrateLegacyData({ oldUserData, newUserData, logger: { info() {}, error() {} } });

  assert.equal(result.migrated, false);
  assert.equal(
    fs.readFileSync(path.join(newData, "profiles.json"), "utf8"),
    '{"profiles":["nova"]}\n'
  );
});

test("sem dados antigos, usa a pasta nova vazia", (t) => {
  const root = tempRoot(t);
  const result = migrateLegacyData({
    oldUserData: path.join(root, "JennyAI Local"),
    newUserData: path.join(root, "Orbe Studio"),
    logger: { info() {}, error() {} }
  });

  assert.equal(result.migrated, false);
  assert.equal(result.dataDir, path.join(root, "Orbe Studio", "data"));
  assert.equal(fs.existsSync(result.dataDir), false);
});
