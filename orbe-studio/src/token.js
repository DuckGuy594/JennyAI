import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const TOKEN_FILE = "gateway-token.txt";
export const TOKEN_BYTES = 32;

/** Gera um token hexadecimal de 32 bytes (64 caracteres). */
export function generateToken() {
  return crypto.randomBytes(TOKEN_BYTES).toString("hex");
}

export function tokenPath(dataDir) {
  return path.join(path.resolve(dataDir), TOKEN_FILE);
}

export function readGatewayToken(dataDir) {
  try {
    return fs.readFileSync(tokenPath(dataDir), "utf8").trim();
  } catch {
    return "";
  }
}

/**
 * Grava o token com permissão restrita e troca o arquivo de forma atômica.
 * No Windows o chmod é limitado, mas a pasta de dados já pertence ao usuário.
 */
export function writeGatewayToken(dataDir, token = generateToken()) {
  const value = String(token ?? "").trim();
  if (!value) throw new Error("token vazio");

  const directory = path.resolve(dataDir);
  fs.mkdirSync(directory, { recursive: true });
  const file = tokenPath(directory);
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, `${value}\n`, { encoding: "utf8", mode: 0o600 });
  fs.renameSync(temporary, file);
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    // O Windows não aplica o modo POSIX; a pasta do usuário continua privada.
  }
  return value;
}

export function removeGatewayToken(dataDir) {
  try {
    fs.rmSync(tokenPath(dataDir), { force: true });
    return true;
  } catch {
    return false;
  }
}

/**
 * Prepara o token do gateway sem mudar instalações existentes.
 *
 * - `config.json` ou `GATEWAY_TOKEN` sempre vencem.
 * - Se já existe `gateway-token.txt`, ele é reutilizado.
 * - Só uma instalação nova (sem `profiles.json`) ganha um token automático.
 *   Instalações antigas continuam sem token para não quebrar o addon que ainda
 *   envia `gameKey` vazio; a interface permite ativar depois.
 */
export function ensureGatewayToken({ dataDir, config, log = console } = {}) {
  if (!config || typeof config !== "object") throw new Error("config é obrigatório");
  if (!dataDir) throw new Error("dataDir é obrigatório");

  const explicit = String(config.token ?? "").trim();
  if (explicit) {
    config.token = explicit;
    config.tokenManaged = false;
    config.tokenSource = "config";
    return { token: explicit, managed: false, source: "config", created: false };
  }

  const stored = readGatewayToken(dataDir);
  if (stored) {
    config.token = stored;
    config.tokenManaged = true;
    config.tokenSource = "file";
    return { token: stored, managed: true, source: "file", created: false };
  }

  const profilesFile = path.join(path.resolve(dataDir), "profiles.json");
  if (fs.existsSync(profilesFile)) {
    config.token = "";
    config.tokenManaged = false;
    config.tokenSource = "none";
    return { token: "", managed: false, source: "none", created: false };
  }

  const token = writeGatewayToken(dataDir, generateToken());
  config.token = token;
  config.tokenManaged = true;
  config.tokenSource = "file";
  log.info?.("[gateway] token local criado para esta instalação.");
  return { token, managed: true, source: "file", created: true };
}
