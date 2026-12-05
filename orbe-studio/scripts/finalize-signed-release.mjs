/**
 * Finaliza um instalador assinado pelo SignPath.
 *
 * Uso:
 *   node scripts/finalize-signed-release.mjs <caminho-do-instalador-assinado>
 *
 * O script:
 *   1. copia o instalador assinado para dist/installer/;
 *   2. regenera o .blockmap a partir dos bytes assinados;
 *   3. atualiza sha512, size e releaseDate no latest.yml;
 *   4. grava um SHA256SUMS.txt com o SHA-256 do instalador.
 *
 * O electron-updater usa o sha512 e o blockmap publicados na release. Como a
 * assinatura Authenticode altera os bytes do arquivo, os dois precisam ser
 * recalculados depois do SignPath.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { buildBlockMap } = require("app-builder-lib/out/targets/blockmap/blockmap.js");

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const version = packageJson.version;

const signedPath = process.argv[2];
if (!signedPath) {
  console.error("uso: node scripts/finalize-signed-release.mjs <instalador-assinado>");
  process.exit(1);
}

const source = path.resolve(signedPath);
if (!fs.existsSync(source)) {
  console.error(`[signing] instalador assinado não encontrado: ${source}`);
  process.exit(1);
}

const installerName = path.basename(source);
const expectedName = `Orbe-Studio-Setup-${version}-win-x64.exe`;
if (installerName !== expectedName) {
  console.error(`[signing] esperava ${expectedName}, recebi ${installerName}`);
  process.exit(1);
}

const installerDir = path.join(root, "dist", "installer");
fs.mkdirSync(installerDir, { recursive: true });
const target = path.join(installerDir, installerName);
if (path.resolve(source) !== path.resolve(target)) {
  fs.copyFileSync(source, target);
}

const bytes = fs.readFileSync(target);
const sha256 = crypto.createHash("sha256").update(bytes).digest("hex").toUpperCase();
const sha512 = crypto.createHash("sha512").update(bytes).digest("base64");
const size = bytes.length;

const blockmap = path.join(installerDir, `${installerName}.blockmap`);
await buildBlockMap(target, "gzip", blockmap);

const latestPath = path.join(installerDir, "latest.yml");
const releaseDate = new Date().toISOString();
let latest;
if (fs.existsSync(latestPath)) {
  latest = fs.readFileSync(latestPath, "utf8");
  latest = latest
    .replace(/^(\s*sha512:\s*).*$/gm, `$1${sha512}`)
    .replace(/^(\s*size:\s*)\d+\s*$/gm, `$1${size}`)
    .replace(/^releaseDate:.*$/gm, `releaseDate: '${releaseDate}'`);
} else {
  latest = [
    `version: ${version}`,
    "files:",
    `  - url: ${installerName}`,
    `    sha512: ${sha512}`,
    `    size: ${size}`,
    `path: ${installerName}`,
    `sha512: ${sha512}`,
    `releaseDate: '${releaseDate}'`,
    ""
  ].join("\n");
}
fs.writeFileSync(latestPath, latest, "utf8");

fs.writeFileSync(
  path.join(installerDir, "SHA256SUMS.txt"),
  `${sha256}  ${installerName}\n`,
  "utf8"
);

console.log(`[signing] instalador: ${target}`);
console.log(`[signing] tamanho: ${size} bytes`);
console.log(`[signing] SHA-256: ${sha256}`);
console.log(`[signing] blockmap: ${blockmap} (${fs.statSync(blockmap).size} bytes)`);
console.log(`[signing] latest.yml atualizado: ${latestPath}`);
