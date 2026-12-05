import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { PackStore } from "../src/packs.js";
import { ToolCatalog, ToolsError, compareVersions } from "../src/tools.js";

const silentLog = { info() {}, warn() {}, error() {}, log() {} };
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

function makePack(overrides = {}) {
  return {
    format: "orbe-pack",
    schemaVersion: 1,
    id: "luna",
    name: "Luna",
    version: "1.0.0",
    author: "Orbe Tools",
    description: "Pacote de teste do catálogo.",
    license: "CC-BY-4.0",
    language: "pt_br",
    tags: ["teste"],
    cover: "cover",
    media: [
      {
        id: "cover",
        name: "cover.png",
        type: "image/png",
        data: PNG
      }
    ],
    personas: [
      {
        name: "Luna",
        tagline: "Curiosa.",
        systemPrompt: "Você é Luna, uma companheira curiosa.",
        greeting: "Oi!"
      }
    ],
    prompts: [
      {
        title: "Primeira conversa",
        text: "O que você gosta de fazer?"
      }
    ],
    skills: [
      {
        name: "Diálogo enxuto",
        description: "Falas curtas.",
        instruction: "Use falas curtas."
      }
    ],
    presets: [
      {
        name: "Conversa calma",
        base: "balanced",
        overrides: { temperature: 0.7 }
      }
    ],
    ...overrides
  };
}

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "orbe-tools-"));
  const catalogDir = path.join(root, "catalog");
  const dataDir = path.join(root, "data");
  fs.mkdirSync(catalogDir, { recursive: true });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const writePack = (file, pack) => {
    fs.writeFileSync(path.join(catalogDir, file), `${JSON.stringify(pack, null, 2)}\n`, "utf8");
  };
  const writeCatalog = (packs, overrides = {}) => {
    fs.writeFileSync(
      path.join(catalogDir, "catalog.json"),
      `${JSON.stringify({
        format: "orbe-tools",
        schemaVersion: 1,
        updatedAt: "2026-12-02T12:00:00.000Z",
        packs,
        ...overrides
      }, null, 2)}\n`,
      "utf8"
    );
  };

  return { root, catalogDir, dataDir, writePack, writeCatalog };
}

test("compareVersions entende versões simples", () => {
  assert.equal(compareVersions("1.0.0", "1.0.0"), 0);
  assert.equal(compareVersions("1.1.0", "1.0.0"), 1);
  assert.equal(compareVersions("1.0.0", "1.1.0"), -1);
  assert.equal(compareVersions("2.0.0-beta", "2.0.0"), 0);
  assert.equal(compareVersions("", "1.0.0"), -1);
});

test("catálogo lista, marca instalado e instala com substituição", (t) => {
  const { catalogDir, dataDir, writePack, writeCatalog } = setup(t);
  const packStore = new PackStore(dataDir, silentLog);
  const catalog = new ToolCatalog(catalogDir, { packStore, log: silentLog });

  writePack("luna.orbe", makePack());
  writePack("mira.orbe", makePack({
    id: "mira",
    name: "Mira",
    language: "en",
    cover: "",
    media: [],
    tags: ["companion"]
  }));
  writeCatalog([
    { id: "luna", file: "luna.orbe", featured: true },
    { id: "mira", file: "mira.orbe" }
  ]);

  const initial = catalog.list();
  assert.equal(initial.format, "orbe-tools");
  assert.equal(initial.schemaVersion, 1);
  assert.equal(initial.packs.length, 2);
  assert.equal(initial.stats.available, 2);
  assert.equal(initial.stats.installed, 0);
  assert.equal(initial.packs[0].featured, true);
  assert.equal(initial.packs[0].cover, "/api/tools/luna/cover");
  assert.deepEqual(initial.packs[0].contents.personas, ["Luna"]);
  assert.deepEqual(initial.packs[0].contents.skills, ["Diálogo enxuto"]);
  assert.equal(initial.packs[0].counts.skills, 1);
  assert.equal(initial.stats.skills, 2);
  assert.equal(initial.packs[0].kind, "mixed");
  assert.equal(initial.packs[1].cover, "");

  const cover = catalog.cover("luna");
  assert.equal(cover.type, "image/png");
  assert.ok(cover.buffer.length > 8);

  const installed = catalog.install("luna");
  assert.equal(installed.id, "luna");
  assert.equal(packStore.get("luna").name, "Luna");

  const afterInstall = catalog.list();
  assert.equal(afterInstall.stats.installed, 1);
  assert.equal(afterInstall.packs[0].installed, true);
  assert.equal(afterInstall.packs[0].installedVersion, "1.0.0");
  assert.equal(afterInstall.packs[0].updateAvailable, false);

  assert.throws(() => catalog.install("luna"), (error) => error.code === "exists" && error.status === 409);

  writePack("luna.orbe", makePack({ version: "1.1.0", name: "Luna Atualizada" }));
  const afterUpdate = catalog.list();
  assert.equal(afterUpdate.packs[0].updateAvailable, true);
  assert.equal(afterUpdate.stats.updates, 1);

  const updated = catalog.install("luna", { replace: true });
  assert.equal(updated.version, "1.1.0");
  assert.equal(updated.name, "Luna Atualizada");
  assert.equal(catalog.list().packs[0].updateAvailable, false);
});

test("catálogo inválido falha e entradas inseguras são ignoradas", (t) => {
  const { catalogDir, dataDir, writePack, writeCatalog } = setup(t);
  const packStore = new PackStore(dataDir, silentLog);
  const catalog = new ToolCatalog(catalogDir, { packStore, log: silentLog });

  assert.throws(() => catalog.list(), (error) => error instanceof ToolsError && error.code === "catalog");

  writeCatalog([], { format: "outro-formato" });
  assert.throws(() => catalog.list(), (error) => error instanceof ToolsError && error.code === "catalog");

  writePack("luna.orbe", makePack());
  writeCatalog([
    { id: "luna", file: "../luna.orbe" },
    { id: "mira", file: "mira.orbe" },
    { id: "luna", file: "luna.orbe" }
  ]);
  const listed = catalog.list();
  assert.equal(listed.packs.length, 1);
  assert.equal(listed.packs[0].id, "luna");
  assert.equal(catalog.cover("mira"), null);
  assert.throws(() => catalog.install("mira"), (error) => error.status === 404);
});
