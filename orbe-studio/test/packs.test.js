import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { PackError, PackStore, slugify, validatePack } from "../src/packs.js";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

function minimalPack(overrides = {}) {
  return {
    format: "orbe-pack",
    schemaVersion: 1,
    id: "luna",
    name: "Luna",
    version: "1.0.0",
    author: "DuckGuy594",
    description: "Uma companheira curiosa para testar o pacote.",
    license: "CC-BY-4.0",
    language: "pt_br",
    tags: ["fantasia", "companheira"],
    personas: [
      {
        name: "Luna",
        tagline: "Curiosa e afetuosa.",
        description: "Uma persona de teste.",
        systemPrompt: "Você é Luna, uma companheira curiosa.",
        greeting: "Oi! O que vamos fazer hoje?"
      }
    ],
    ...overrides
  };
}

function tempStore(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "orbe-packs-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root, store: new PackStore(root, { warn() {}, info() {}, error() {} }) };
}

test("slugify normaliza nomes e limita o tamanho", () => {
  assert.equal(slugify("Luna, a Curiosa!"), "luna-a-curiosa");
  assert.equal(slugify("  Ação  "), "acao");
  assert.equal(slugify(""), "");
  assert.equal(slugify("x".repeat(120)).length, 80);
});

test("valida e normaliza um pacote mínimo", () => {
  const result = validatePack(minimalPack(), { now: Date.parse("2026-12-02T12:00:00Z") });
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.pack.format, "orbe-pack");
  assert.equal(result.pack.schemaVersion, 2);
  assert.equal(result.pack.id, "luna");
  assert.equal(result.pack.kind, "mixed");
  assert.equal(result.pack.personas[0].id, "luna");
  assert.equal(result.pack.personas[0].name, "Luna");
  assert.equal(result.pack.createdAt, "2026-12-02T12:00:00.000Z");
  assert.equal(result.pack.updatedAt, "2026-12-02T12:00:00.000Z");
  assert.deepEqual(result.pack.skills, []);
  assert.deepEqual(result.pack.media, []);
});

test("exige nome e pelo menos um conteúdo", () => {
  const result = validatePack({ personas: [], prompts: [], presets: [] });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.path === "name"));
  assert.ok(result.errors.some((error) => error.path === "content"));
});

test("ignora campos desconhecidos em vez de copiá-los", () => {
  const result = validatePack(minimalPack({
    evil: "não deve entrar",
    personas: [{ ...minimalPack().personas[0], script: "alert(1)" }]
  }));
  assert.equal(result.ok, true);
  assert.equal("evil" in result.pack, false);
  assert.equal("script" in result.pack.personas[0], false);
  assert.ok(result.warnings.some((warning) => warning.includes("evil")));
  assert.ok(result.warnings.some((warning) => warning.includes("script")));
});

test("valida tipo de pacote e content skills", () => {
  const result = validatePack(minimalPack({
    schemaVersion: 2,
    kind: "style",
    skills: [
      {
        name: "Diálogo enxuto",
        description: "Falas curtas.",
        instruction: "Use falas curtas, com no máximo três frases.",
        tags: ["dialogo"],
        language: "pt_br"
      },
      { name: "Lore local", instruction: "A vila fica no vale." }
    ]
  }));
  assert.equal(result.ok, true);
  assert.equal(result.pack.schemaVersion, 2);
  assert.equal(result.pack.kind, "style");
  assert.equal(result.pack.skills.length, 2);
  assert.equal(result.pack.skills[0].id, "dialogo-enxuto");
  assert.equal(result.pack.skills[0].language, "pt_br");
  assert.equal(result.pack.skills[1].language, "multi");
});

test("rejeita tipo inválido e skill sem instrução", () => {
  const result = validatePack(minimalPack({
    schemaVersion: 2,
    kind: "turbo",
    skills: [{ name: "Vazia" }]
  }));
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.path === "kind"));
  assert.ok(result.errors.some((error) => error.path === "skills[0].instruction"));
});

test("pacote só com skills é válido", () => {
  const result = validatePack({
    format: "orbe-pack",
    schemaVersion: 2,
    id: "estilo",
    name: "Estilo",
    kind: "style",
    skills: [{ name: "Humor", instruction: "Use humor leve." }]
  });
  assert.equal(result.ok, true);
  assert.equal(result.pack.personas.length, 0);
  assert.equal(result.pack.skills.length, 1);
});

test("aceita v1 e recusa schema desconhecido", () => {
  const v1 = validatePack(minimalPack({ schemaVersion: 1 }));
  assert.equal(v1.ok, true);
  assert.equal(v1.pack.schemaVersion, 2);

  const future = validatePack(minimalPack({ schemaVersion: 3 }));
  assert.equal(future.ok, false);
  assert.ok(future.errors.some((error) => error.path === "schemaVersion"));
});

test("rejeita ids repetidos dentro da mesma lista", () => {
  const result = validatePack(minimalPack({
    personas: [
      { name: "Luna", systemPrompt: "Uma." },
      { name: "Luna", systemPrompt: "Outra." }
    ]
  }));
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.path === "personas[1].id"));
});

test("valida a capa e as imagens embutidas", () => {
  const valid = validatePack(minimalPack({
    media: [{ id: "cover", name: "capa.png", type: "image/png", data: PNG }],
    cover: "cover"
  }));
  assert.equal(valid.ok, true);
  assert.equal(valid.pack.cover, "cover");
  assert.equal(valid.pack.media[0].type, "image/png");

  const missing = validatePack(minimalPack({ cover: "nao-existe" }));
  assert.equal(missing.ok, false);
  assert.ok(missing.errors.some((error) => error.path === "cover"));

  const invalid = validatePack(minimalPack({
    media: [{ id: "cover", name: "capa.png", type: "image/png", data: "data:image/png;base64,AAAA" }]
  }));
  assert.equal(invalid.ok, false);
  assert.ok(invalid.errors.some((error) => error.path === "media[0].data"));
});

test("valida o preset base e normaliza overrides", () => {
  const valid = validatePack(minimalPack({
    presets: [{ name: "Longa", base: "immersive", overrides: { temperature: 0.7, numPredict: 180 } }]
  }));
  assert.equal(valid.ok, true);
  assert.equal(valid.pack.presets[0].base, "immersive");
  assert.equal(valid.pack.presets[0].overrides.temperature, 0.7);

  const invalid = validatePack(minimalPack({
    presets: [{ name: "Quebrada", base: "turbo" }]
  }));
  assert.equal(invalid.ok, false);
  assert.ok(invalid.errors.some((error) => error.path === "presets[0].base"));
});

test("PackStore salva, lista, lê, atualiza e remove", (t) => {
  const { store } = tempStore(t);
  const saved = store.save(minimalPack({
    createdAt: "2020-01-01T00:00:00.000Z",
    kind: "style",
    skills: [{ name: "Ritmo", instruction: "Uma ação por resposta." }]
  }));
  assert.equal(saved.id, "luna");
  assert.equal(store.list().length, 1);
  assert.equal(store.list()[0].counts.personas, 1);
  assert.equal(store.list()[0].counts.skills, 1);
  assert.equal(store.list()[0].kind, "style");
  assert.equal(store.get("luna").name, "Luna");

  const updated = store.update("luna", { ...saved, name: "Luna Renomeada" });
  assert.equal(updated.name, "Luna Renomeada");
  assert.equal(updated.createdAt, "2020-01-01T00:00:00.000Z");
  assert.notEqual(updated.updatedAt, "2020-01-01T00:00:00.000Z");

  assert.equal(store.remove("luna"), true);
  assert.equal(store.get("luna"), null);
  assert.equal(store.remove("luna"), false);
});

test("PackStore recusa id existente sem replace", (t) => {
  const { store } = tempStore(t);
  store.save(minimalPack());
  assert.throws(
    () => store.save(minimalPack()),
    (error) => error instanceof PackError && error.code === "exists" && error.status === 409
  );
  const replaced = store.save(minimalPack({ name: "Luna 2" }), { replace: true });
  assert.equal(replaced.name, "Luna 2");
});

test("importação exige formato e versão de schema", (t) => {
  const { store } = tempStore(t);
  assert.throws(
    () => store.import({ ...minimalPack(), format: undefined }),
    (error) => error instanceof PackError && error.code === "invalid"
  );
  assert.throws(
    () => store.import({ ...minimalPack(), schemaVersion: 99 }),
    (error) => error instanceof PackError && error.code === "invalid"
  );
  const imported = store.import(minimalPack());
  assert.equal(imported.id, "luna");
  assert.match(store.export("luna"), /"format": "orbe-pack"/);
});

test("exporta o pacote com capa e metadados", (t) => {
  const { store } = tempStore(t);
  store.save(minimalPack({
    media: [{ id: "cover", name: "capa.png", type: "image/png", data: PNG }],
    cover: "cover"
  }));
  const summary = store.list()[0];
  assert.match(summary.cover, /^data:image\/png;base64,/);
  const exported = JSON.parse(store.export("luna"));
  assert.equal(exported.cover, "cover");
  assert.equal(exported.media[0].id, "cover");
});

test("PackStore exporta tudo e substitui a biblioteca em bloco", (t) => {
  const { store } = tempStore(t);
  store.save(minimalPack());
  store.save(minimalPack({ id: "nova", name: "Nova" }));

  const all = store.exportAll();
  assert.equal(all.length, 2);
  assert.deepEqual(all.map((pack) => pack.id).sort(), ["luna", "nova"]);

  const nova = all.find((pack) => pack.id === "nova");
  assert.deepEqual(store.replaceAll([nova]), { packs: 1 });
  assert.deepEqual(store.list().map((pack) => pack.id), ["nova"]);

  // Backup inválido não pode deixar a biblioteca pela metade.
  assert.throws(
    () => store.replaceAll([minimalPack(), minimalPack()]),
    (error) => error instanceof PackError && error.code === "invalid"
  );
  assert.deepEqual(store.list().map((pack) => pack.id), ["nova"]);
});
