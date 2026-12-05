/* Confere se todo singular usado em countText/plural existe em units.
 *
 * Uso: node scripts/audit-units.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import en from "../app/ui/lang/en.js";
import es from "../app/ui/lang/es.js";
import ru from "../app/ui/lang/ru.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = fs.readFileSync(path.join(here, "..", "app/ui/app.js"), "utf8");

const calls = [];
const re = /\b(?:countText|plural)\(\s*[^,]+,\s*"((?:[^"\\]|\\.)*)"\s*,\s*"((?:[^"\\]|\\.)*)"/g;
let match;
while ((match = re.exec(app))) calls.push([match[1], match[2]]);

const missing = [];
for (const [singular] of calls) {
  if (!Object.hasOwn(en.units, singular)) missing.push(singular);
}

const unique = [...new Set(missing)];
console.log(`[units] ${calls.length} chamadas, ${new Set(calls.map(([s]) => s)).size} singulares distintos`);
if (unique.length) {
  console.log(`[units] ${unique.length} singular(es) sem unidade no dicionário:`);
  for (const key of unique) console.log(`  ${key}`);
} else {
  console.log("[units] todas as chamadas têm unidade");
}

for (const [name, dictionary] of [["es", es], ["ru", ru]]) {
  const faltando = [...new Set(calls.map(([s]) => s))].filter((key) => !Object.hasOwn(dictionary.units, key));
  console.log(`[units] ${name}: ${faltando.length ? `${faltando.length} faltando` : "completo"}`);
  for (const key of faltando) console.log(`  ${key}`);
}

process.exitCode = unique.length ? 1 : 0;
