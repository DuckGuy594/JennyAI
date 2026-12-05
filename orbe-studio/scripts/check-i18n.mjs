/* Verifica a paridade das traduções e as chaves usadas em app.js. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import en from "../app/ui/lang/en.js";
import es from "../app/ui/lang/es.js";
import ru from "../app/ui/lang/ru.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const base = Object.keys(en.text);
let failed = false;

for (const [name, dictionary] of [["es", es], ["ru", ru]]) {
  const keys = new Set(Object.keys(dictionary.text));
  const missing = base.filter((key) => !keys.has(key));
  const extra = [...keys].filter((key) => !base.includes(key));
  if (missing.length || extra.length) {
    failed = true;
    console.log(`[i18n] ${name}: ${missing.length} faltando, ${extra.length} sobrando`);
    if (missing.length) console.log(`  faltando: ${missing.slice(0, 8).join(" | ")}`);
    if (extra.length) console.log(`  sobrando: ${extra.slice(0, 8).join(" | ")}`);
  } else {
    console.log(`[i18n] ${name}: ${keys.size} chaves OK`);
  }
}

const appFiles = ["app/ui/app.js", "app/ui/viewer.js"];
const used = new Set();
const re = /\bt\("((?:[^"\\]|\\.)*)"/g;
let match;
for (const file of appFiles) {
  const source = fs.readFileSync(path.join(root, file), "utf8");
  while ((match = re.exec(source))) used.add(match[1]);
}
const missingUsed = [...used].filter((key) => !base.includes(key));
if (missingUsed.length) {
  failed = true;
  console.log(`[i18n] app.js/viewer.js usam ${missingUsed.length} chave(s) sem tradução:`);
  for (const key of missingUsed) console.log(`  ${key}`);
} else {
  console.log(`[i18n] app.js/viewer.js: ${used.size} chaves literais cobertas`);
}

// countText/plural usam o singular como chave em units. Se faltar, o plural
// cai no texto português passado na chamada.
const unitCalls = new Set();
const app = fs.readFileSync(path.join(root, "app/ui/app.js"), "utf8");
const unitRe = /\b(?:countText|plural)\(\s*[^,]+,\s*"((?:[^"\\]|\\.)*)"\s*,\s*"((?:[^"\\]|\\.)*)"/g;
while ((match = unitRe.exec(app))) unitCalls.add(match[1]);
const missingUnits = [...unitCalls].filter((key) => !Object.hasOwn(en.units, key));
if (missingUnits.length) {
  failed = true;
  console.log(`[i18n] countText/plural usa ${missingUnits.length} singular(es) sem units:`);
  for (const key of missingUnits) console.log(`  ${key}`);
} else {
  console.log(`[i18n] units: ${unitCalls.size} singulares usados cobertos`);
}
for (const [name, dictionary] of [["es", es], ["ru", ru]]) {
  const missing = [...unitCalls].filter((key) => !Object.hasOwn(dictionary.units, key));
  if (missing.length) {
    failed = true;
    console.log(`[i18n] units ${name}: ${missing.length} faltando: ${missing.join(" | ")}`);
  }
}

const html = fs.readFileSync(path.join(root, "app/ui/index.html"), "utf8");
const staticKeys = new Set();
const staticRe = /data-i18n(?:-title|-aria-label|-placeholder)?="([^"]+)"/g;
while ((match = staticRe.exec(html))) staticKeys.add(match[1]);
const missingStatic = [...staticKeys].filter((key) => !base.includes(key));
if (missingStatic.length) {
  failed = true;
  console.log(`[i18n] index.html usa ${missingStatic.length} chave(s) sem tradução:`);
  for (const key of missingStatic) console.log(`  ${key}`);
} else {
  console.log(`[i18n] index.html: ${staticKeys.size} chaves estáticas cobertas`);
}

process.exit(failed ? 1 : 0);
