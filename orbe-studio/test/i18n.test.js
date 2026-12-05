import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import en from "../app/ui/lang/en.js";
import es from "../app/ui/lang/es.js";
import ru from "../app/ui/lang/ru.js";
import { defaultTestPrompt, detectUiLanguage, resolveUiLanguage } from "../src/profiles.js";
import { detectLanguage } from "../app/ui/i18n.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const appFile = path.join(here, "..", "app", "ui", "app.js");
const viewerFile = path.join(here, "..", "app", "ui", "viewer.js");
const indexFile = path.join(here, "..", "app", "ui", "index.html");

test("traduções têm as mesmas chaves do inglês", () => {
  const base = Object.keys(en.text).sort();
  for (const [name, dictionary] of [["espanhol", es], ["russo", ru]]) {
    assert.deepEqual(Object.keys(dictionary.text).sort(), base, `chaves de ${name}`);
    assert.deepEqual(Object.keys(dictionary.units).sort(), Object.keys(en.units).sort(), `unidades de ${name}`);
  }
});

test("todas as chaves literais usadas na interface existem", () => {
  const used = new Set();
  const pattern = /\bt\("((?:[^"\\]|\\.)*)"/g;
  for (const file of [appFile, viewerFile]) {
    const source = fs.readFileSync(file, "utf8");
    let match;
    while ((match = pattern.exec(source))) used.add(match[1]);
  }
  assert.ok(used.size > 100, "a interface deve usar o tradutor");
  for (const key of used) {
    assert.ok(Object.hasOwn(en.text, key), `chave sem tradução: ${key}`);
  }
});

test("chaves estáticas do HTML têm tradução", () => {
  const html = fs.readFileSync(indexFile, "utf8");
  const keys = new Set();
  const pattern = /data-i18n(?:-title|-aria-label|-placeholder)?="([^"]+)"/g;
  let match;
  while ((match = pattern.exec(html))) keys.add(match[1]);
  assert.ok(keys.size > 10, "o HTML deve usar o tradutor");
  for (const key of keys) {
    assert.ok(Object.hasOwn(en.text, key), `chave estática sem tradução: ${key}`);
  }
});

test("todo singular de countText/plural tem unidade nas três traduções", () => {
  const source = fs.readFileSync(appFile, "utf8");
  const pattern = /\b(?:countText|plural)\(\s*[^,]+,\s*"((?:[^"\\]|\\.)*)"\s*,\s*"((?:[^"\\]|\\.)*)"/g;
  const units = new Set();
  let match;
  while ((match = pattern.exec(source))) units.add(match[1]);
  assert.ok(units.size > 10, "a interface deve usar plural traduzido");
  for (const [name, dictionary] of [["inglês", en], ["espanhol", es], ["russo", ru]]) {
    for (const key of units) {
      assert.ok(Object.hasOwn(dictionary.units, key), `unidade sem tradução em ${name}: ${key}`);
    }
  }
});

test("prompt do chat de teste acompanha o idioma da interface", () => {
  assert.match(defaultTestPrompt("Jenny", "pt_br"), /português do Brasil/);
  assert.match(defaultTestPrompt("Jenny", "en"), /Reply in English/);
  assert.match(defaultTestPrompt("Jenny", "es"), /Responde en español/);
  assert.match(defaultTestPrompt("Jenny", "ru"), /Отвечай по-русски/);
});

test("detecta o idioma pelo idioma base e cai no inglês", () => {
  const cases = [
    ["pt-BR", "pt_br"],
    ["pt-PT", "pt_br"],
    ["en-US", "en"],
    ["en-GB", "en"],
    ["es-419", "es"],
    ["es-MX", "es"],
    ["ru-RU", "ru"],
    ["fr-FR", "en"],
    ["de-DE", "en"],
    ["zh-CN", "en"],
    ["", "en"],
    [undefined, "en"]
  ];
  for (const [tag, expected] of cases) {
    assert.equal(detectUiLanguage(tag), expected, `servidor: ${tag}`);
    assert.equal(detectLanguage(tag), expected, `interface: ${tag}`);
  }
});

test("auto resolve pelo locale do sistema e idioma inválido cai no inglês", () => {
  assert.equal(resolveUiLanguage("auto", "pt-BR"), "pt_br");
  assert.equal(resolveUiLanguage("auto", "pt-PT"), "pt_br");
  assert.equal(resolveUiLanguage("auto", "es-MX"), "es");
  assert.equal(resolveUiLanguage("auto", "fr-FR"), "en");
  assert.equal(resolveUiLanguage("es", "fr-FR"), "es");
  assert.equal(resolveUiLanguage("fr", "pt-BR"), "en");
  assert.match(defaultTestPrompt("Jenny", "auto", "pt-BR"), /português do Brasil/);
  assert.match(defaultTestPrompt("Jenny", "auto", "fr-FR"), /Reply in English/);
  assert.match(defaultTestPrompt("Jenny", "fr"), /Reply in English/);
});

test("textos dinâmicos do servidor também estão traduzidos", () => {
  const dynamic = [
    "Econômico", "Equilibrado", "Imersivo",
    "Respostas rápidas e menor uso de memória.",
    "Bom equilíbrio entre qualidade, memória e velocidade.",
    "Mais contexto e respostas maiores; usa mais RAM/VRAM.",
    "Curiosa, brincalhona e afetuosa.",
    "Reservada, sensível e observadora.",
    "Expansiva, energética e leal.",
    "Guardiã corajosa, doce e manhosa.",
    "Curiosa, irrequieta e contagiante.",
    "Sarcástica, independente e protetora.",
    "Personagem personalizada.",
    "Contexto", "Resposta máxima", "Criatividade",
    "Amostragem top-p", "Amostragem top-k", "Penalidade de repetição",
    "Camadas na GPU", "Threads de CPU", "Tempo limite"
  ];
  for (const key of dynamic) {
    assert.ok(Object.hasOwn(en.text, key), `texto dinâmico sem tradução: ${key}`);
  }
});
