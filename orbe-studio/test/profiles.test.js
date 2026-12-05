import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { ProfileStore } from "../src/profiles.js";

const silentLog = { info() {}, warn() {}, error() {}, log() {} };
const REPLACEMENT = "\uFFFD";

function setup(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "orbe-profiles-"));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  return dataDir;
}

function writeState(dataDir, profiles) {
  fs.writeFileSync(
    path.join(dataDir, "profiles.json"),
    `${JSON.stringify({ version: 1, settings: { language: "pt_br" }, profiles }, null, 2)}\n`,
    "utf8"
  );
}

test("nova instalação começa com o idioma automático", (t) => {
  const dataDir = setup(t);
  const store = new ProfileStore(dataDir, silentLog);
  assert.equal(store.getSettings().language, "auto");
});

test("instalação existente mantém o idioma salvo", (t) => {
  const dataDir = setup(t);
  writeState(dataDir, {});
  const store = new ProfileStore(dataDir, silentLog);
  assert.equal(store.getSettings().language, "pt_br");
});

test("aceita auto e ignora idioma inválido ao salvar", (t) => {
  const dataDir = setup(t);
  const store = new ProfileStore(dataDir, silentLog);
  store.updateSettings({ language: "es" });
  assert.equal(store.getSettings().language, "es");
  store.updateSettings({ language: "auto" });
  assert.equal(store.getSettings().language, "auto");
  store.updateSettings({ language: "fr" });
  assert.equal(store.getSettings().language, "auto");
});

test("keep_alive do Ollama começa vazio e só aceita valores válidos", (t) => {
  const dataDir = setup(t);
  const store = new ProfileStore(dataDir, silentLog);
  assert.equal(store.getSettings().ollamaKeepAlive, "");
  store.updateSettings({ ollamaKeepAlive: "30m" });
  assert.equal(store.getSettings().ollamaKeepAlive, "30m");
  store.updateSettings({ ollamaKeepAlive: "-1" });
  assert.equal(store.getSettings().ollamaKeepAlive, "-1");
  store.updateSettings({ ollamaKeepAlive: "para sempre" });
  assert.equal(store.getSettings().ollamaKeepAlive, "");
});

test("corrige taglines padrão gravadas com U+FFFD por versões antigas", (t) => {
  const dataDir = setup(t);
  writeState(dataDir, {
    mika: { id: "mika", tagline: `Reservada, sens${REPLACEMENT}vel e observadora.` },
    lucy: { id: "lucy", tagline: `Expansiva, energ${REPLACEMENT}tica e leal.` },
    bia: { id: "bia", tagline: `Guardi${REPLACEMENT} corajosa, doce e manhosa.` },
    galath: { id: "galath", tagline: `Sarc${REPLACEMENT}stica, independente e protetora.` }
  });

  const store = new ProfileStore(dataDir, silentLog);

  assert.equal(store.get("mika").tagline, "Reservada, sensível e observadora.");
  assert.equal(store.get("lucy").tagline, "Expansiva, energética e leal.");
  assert.equal(store.get("bia").tagline, "Guardiã corajosa, doce e manhosa.");
  assert.equal(store.get("galath").tagline, "Sarcástica, independente e protetora.");

  const raw = fs.readFileSync(path.join(dataDir, "profiles.json"), "utf8");
  assert.equal(raw.includes(REPLACEMENT), false);
});

test("corrige a tagline anterior de um pacote aplicado", (t) => {
  const dataDir = setup(t);
  writeState(dataDir, {
    mika: {
      id: "mika",
      tagline: "Reservada, sensível e observadora.",
      appliedPack: {
        packId: "teste",
        previous: { tagline: `Reservada, sens${REPLACEMENT}vel e observadora.` }
      }
    }
  });

  const store = new ProfileStore(dataDir, silentLog);
  const raw = store.exportRaw();

  assert.equal(
    raw.profiles.mika.appliedPack.previous.tagline,
    "Reservada, sensível e observadora."
  );
});

test("não sobrescreve tagline personalizada que contém U+FFFD", (t) => {
  const dataDir = setup(t);
  const custom = `Minha amiga sens${REPLACEMENT}vel`;
  writeState(dataDir, {
    mika: { id: "mika", tagline: custom },
    "npc-local": { id: "npc-local", name: "NPC", tagline: custom }
  });

  const store = new ProfileStore(dataDir, silentLog);

  assert.equal(store.get("mika").tagline, custom);
  assert.equal(store.get("npc-local").tagline, custom);
});

test("corrige taglines padrão ao restaurar um backup", (t) => {
  const dataDir = setup(t);
  const store = new ProfileStore(dataDir, silentLog);

  store.importRaw({
    settings: {},
    profiles: {
      lucy: { id: "lucy", tagline: `Expansiva, energ${REPLACEMENT}tica e leal.` }
    }
  });

  assert.equal(store.get("lucy").tagline, "Expansiva, energética e leal.");
});

test("mantém acentos ao gravar e recarregar o histórico", (t) => {
  const dataDir = setup(t);
  const store = new ProfileStore(dataDir, silentLog);
  const agent = { id: "jenny", profileId: "jenny", name: "Jenny" };

  store.remember(agent, "user", "Steve: Olá, tudo bem?");
  store.remember(agent, "assistant", "Olá! Sim, estou ótima.");

  const raw = fs.readFileSync(path.join(dataDir, "profiles.json"), "utf8");
  assert.match(raw, /Olá, tudo bem\?/);
  assert.match(raw, /estou ótima/);
  assert.equal(raw.includes(REPLACEMENT), false);

  const reloaded = new ProfileStore(dataDir, silentLog);
  assert.deepEqual(
    reloaded.history("jenny").map((entry) => entry.content),
    ["Steve: Olá, tudo bem?", "Olá! Sim, estou ótima."]
  );
});

test("tema aceita claro e escuro e volta ao escuro quando inválido", (t) => {
  const dataDir = setup(t);
  const store = new ProfileStore(dataDir, silentLog);

  assert.equal(store.getSettings().theme, "dark");

  store.updateSettings({ theme: "light" });
  assert.equal(store.getSettings().theme, "light");

  store.updateSettings({ theme: "neon" });
  assert.equal(store.getSettings().theme, "light");

  const reloaded = new ProfileStore(dataDir, silentLog);
  assert.equal(reloaded.getSettings().theme, "light");

  reloaded.updateSettings({ theme: "dark" });
  assert.equal(new ProfileStore(dataDir, silentLog).getSettings().theme, "dark");
});

