import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  TOKEN_FILE,
  ensureGatewayToken,
  generateToken,
  readGatewayToken,
  removeGatewayToken,
  tokenPath,
  writeGatewayToken
} from "../src/token.js";

const silentLog = { info() {}, warn() {}, error() {} };

function tempDir(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "orbe-token-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test("generateToken cria 64 caracteres hexadecimais e não repete", () => {
  const token = generateToken();
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.notEqual(token, generateToken());
});

test("ensureGatewayToken cria o token em uma instalação nova e o reutiliza", (t) => {
  const directory = tempDir(t);
  const config = { token: "" };

  const first = ensureGatewayToken({ dataDir: directory, config, log: silentLog });
  assert.equal(first.created, true);
  assert.equal(first.managed, true);
  assert.equal(first.source, "file");
  assert.match(first.token, /^[a-f0-9]{64}$/);
  assert.equal(config.token, first.token);
  assert.equal(config.tokenManaged, true);
  assert.equal(config.tokenSource, "file");
  assert.equal(readGatewayToken(directory), first.token);
  assert.equal(fs.readFileSync(tokenPath(directory), "utf8").trim(), first.token);

  const secondConfig = { token: "" };
  const second = ensureGatewayToken({ dataDir: directory, config: secondConfig, log: silentLog });
  assert.equal(second.created, false);
  assert.equal(second.token, first.token);
  assert.equal(secondConfig.token, first.token);
  assert.equal(secondConfig.tokenSource, "file");
});

test("instalação existente sem token continua sem token", (t) => {
  const directory = tempDir(t);
  fs.writeFileSync(path.join(directory, "profiles.json"), '{"version":1,"profiles":[]}');

  const config = { token: "" };
  const result = ensureGatewayToken({ dataDir: directory, config, log: silentLog });
  assert.equal(result.created, false);
  assert.equal(result.source, "none");
  assert.equal(config.token, "");
  assert.equal(config.tokenManaged, false);
  assert.equal(fs.existsSync(tokenPath(directory)), false);
});

test("token explícito no config vence e não cria arquivo", (t) => {
  const directory = tempDir(t);
  const config = { token: "meu-token-explicito" };

  const result = ensureGatewayToken({ dataDir: directory, config, log: silentLog });
  assert.equal(result.created, false);
  assert.equal(result.source, "config");
  assert.equal(result.managed, false);
  assert.equal(config.token, "meu-token-explicito");
  assert.equal(config.tokenSource, "config");
  assert.equal(fs.existsSync(tokenPath(directory)), false);
});

test("writeGatewayToken, readGatewayToken e removeGatewayToken cobrem o ciclo", (t) => {
  const directory = tempDir(t);
  assert.equal(readGatewayToken(directory), "");

  writeGatewayToken(directory, "token-de-teste");
  assert.equal(readGatewayToken(directory), "token-de-teste");
  assert.equal(path.basename(tokenPath(directory)), TOKEN_FILE);

  assert.equal(removeGatewayToken(directory), true);
  assert.equal(readGatewayToken(directory), "");
  assert.equal(removeGatewayToken(directory), true);
});
