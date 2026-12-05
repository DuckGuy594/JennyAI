#!/usr/bin/env node
/*
 * Checagens antes de publicar o Orbe Studio.
 *
 * Roda no CI e localmente. Não faz build nem altera arquivos: só confere
 * versão, documentação, arquivos proibidos no Git, caminhos pessoais, padrões
 * de chave e o conteúdo do pacote portátil (quando dist/ existe).
 *
 * Uso: npm run release:check
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO = path.join(ROOT, "..");
const failures = [];
const notes = [];

function pass(message) {
  console.log(`ok    ${message}`);
}

function fail(message) {
  failures.push(message);
  console.log(`FAIL  ${message}`);
}

function note(message) {
  notes.push(message);
  console.log(`note  ${message}`);
}

function read(file) {
  return fs.readFileSync(file, "utf8");
}

function relative(file) {
  return path.relative(REPO, file).replaceAll("\\", "/");
}

/* ------------------------------- Versão -------------------------------- */

const pkg = JSON.parse(read(path.join(ROOT, "package.json")));
const serverSource = read(path.join(ROOT, "src", "server.js"));
const versionMatch = serverSource.match(/GATEWAY_VERSION\s*=\s*"([^"]+)"/);
if (!versionMatch) {
  fail("GATEWAY_VERSION não encontrado em src/server.js.");
} else if (versionMatch[1] !== pkg.version) {
  fail(`versão divergente: package.json ${pkg.version} x GATEWAY_VERSION ${versionMatch[1]}.`);
} else {
  pass(`versão ${pkg.version} igual em package.json e src/server.js.`);
}

/* ----------------------------- Documentação ---------------------------- */

const required = [
  "README.md",
  "SECURITY.md",
  "VALIDATION.md",
  "FORMATS.md",
  "SIGNING.md",
  "LICENSE",
  "THIRD-PARTY-NOTICES.txt",
  "package-lock.json"
];
for (const file of required) {
  if (!fs.existsSync(path.join(ROOT, file))) fail(`arquivo obrigatório ausente: orbe-studio/${file}.`);
}
if (required.every((file) => fs.existsSync(path.join(ROOT, file)))) {
  pass("documentação e arquivos de release presentes.");
}

const changelogFile = path.join(REPO, "CHANGELOG.md");
if (!fs.existsSync(changelogFile)) {
  fail("CHANGELOG.md não encontrado na raiz do repositório.");
} else {
  const changelog = read(changelogFile);
  const versionHeading = new RegExp(`^## (?:Orbe Studio )?${pkg.version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "m");
  if (versionHeading.test(changelog)) {
    pass(`CHANGELOG.md tem a seção ${pkg.version}.`);
  } else if (/^## Unreleased\b/m.test(changelog)) {
    note(`CHANGELOG.md ainda não tem a seção ${pkg.version}; existe uma seção Unreleased.`);
  } else {
    fail(`CHANGELOG.md não tem seção para ${pkg.version} nem Unreleased.`);
  }
}

const workflow = path.join(REPO, ".github", "workflows", "orbe-studio-ci.yml");
if (!fs.existsSync(workflow)) fail("workflow de CI ausente: .github/workflows/orbe-studio-ci.yml.");
else pass("workflow de CI presente.");

/* -------------------------- Arquivos proibidos ------------------------- */

const forbiddenTracked = [
  /^orbe-studio\/config\.json$/i,
  /^orbe-studio\/secrets\.json$/i,
  /^orbe-studio\/gateway-token\.txt$/i,
  /^orbe-studio\/\.env(\.|$)/i,
  /^orbe-studio\/data\//i,
  /^orbe-studio\/dist\//i,
  /^orbe-studio\/node_modules\//i,
  /^orbe-studio\/.*\.(pfx|p12|key|pem)$/i,
  /^orbe-studio\/.*\.log$/i
];

function trackedFiles() {
  try {
    const output = execFileSync("git", ["ls-files", "-z", "--", "orbe-studio"], {
      cwd: REPO,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024
    });
    return output.split("\0").filter(Boolean).map((file) => file.replaceAll("\\", "/"));
  } catch {
    note("git indisponível; pulando a checagem de arquivos rastreados.");
    return null;
  }
}

const tracked = trackedFiles();
if (tracked) {
  const bad = tracked.filter((file) => forbiddenTracked.some((pattern) => pattern.test(file)));
  if (bad.length > 0) fail(`arquivos locais rastreados no Git: ${bad.join(", ")}.`);
  else pass("nenhum arquivo local (config, dados, chaves, build) está rastreado.");

  const missing = required.filter((file) => !tracked.includes(`orbe-studio/${file}`));
  if (missing.length > 0) fail(`arquivos obrigatórios fora do Git: ${missing.join(", ")}.`);
}

/* ------------------------ Caminhos e chaves ---------------------------- */

const TEXT_EXTENSIONS = new Set([
  ".cjs", ".js", ".mjs", ".json", ".md", ".txt", ".yml", ".yaml",
  ".html", ".css", ".ps1", ".xml", ".csv", ".toml"
]);

const SECRET_PATTERNS = [
  { name: "caminho de usuário do Windows", pattern: /[A-Za-z]:\\Users\\[A-Za-z0-9._-]+/ },
  { name: "caminho de usuário do Linux", pattern: /\/home\/[A-Za-z0-9._-]+\// },
  { name: "chave privada", pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: "chave OpenAI", pattern: /\bsk-[A-Za-z0-9_-]{20,}/ },
  { name: "chave Gemini", pattern: /\bAIza[0-9A-Za-z_-]{30,}/ },
  { name: "chave Groq", pattern: /\bgsk_[A-Za-z0-9]{30,}/ },
  { name: "chave NVIDIA", pattern: /\bnvapi-[A-Za-z0-9_-]{20,}/ },
  { name: "chave xAI", pattern: /\bxai-[A-Za-z0-9]{20,}/ },
  { name: "token do GitHub", pattern: /\bgh[pousr]_[A-Za-z0-9]{30,}/ }
];

function walk(directory) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name === "data") continue;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

const sourceFiles = tracked
  ? tracked.map((file) => path.join(REPO, file)).filter((file) => fs.existsSync(file))
  : walk(ROOT);

let scanned = 0;
const findings = [];
for (const file of sourceFiles) {
  const extension = path.extname(file).toLowerCase();
  if (!TEXT_EXTENSIONS.has(extension)) continue;
  if (path.basename(file) === "package-lock.json") continue;
  const stats = fs.statSync(file);
  if (stats.size > 2 * 1024 * 1024) continue;
  const text = read(file);
  scanned += 1;
  for (const { name, pattern } of SECRET_PATTERNS) {
    if (pattern.test(text)) findings.push(`${relative(file)}: ${name}`);
  }
}

if (findings.length > 0) {
  for (const finding of findings) fail(`possível segredo ou caminho pessoal — ${finding}.`);
} else {
  pass(`${scanned} arquivos de texto sem caminhos pessoais ou padrões de chave.`);
}

/* --------------------------- Pacote portátil --------------------------- */

const portable = path.join(ROOT, "dist", "Orbe Studio", "resources", "app");
if (!fs.existsSync(portable)) {
  note("dist/ ainda não existe; pulando a checagem do pacote portátil.");
} else {
  const blocked = ["config.json", "secrets.json", "gateway-token.txt", "data", "test", "scripts", "dist", ".env"];
  const present = blocked.filter((name) => fs.existsSync(path.join(portable, name)));
  if (present.length > 0) fail(`pacote portátil contém arquivos locais: ${present.join(", ")}.`);
  else pass("pacote portátil não contém config, dados, testes, scripts nem chaves.");
}

/* -------------------------------- Fim ---------------------------------- */

if (notes.length > 0) {
  console.log("");
  for (const message of notes) console.log(`nota: ${message}`);
}
if (failures.length > 0) {
  console.error("");
  console.error(`[release-check] ${failures.length} problema(s) encontrado(s).`);
  process.exit(1);
}
console.log("");
console.log(`[release-check] tudo certo para ${pkg.version}.`);
