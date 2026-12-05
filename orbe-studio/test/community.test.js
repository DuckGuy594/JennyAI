import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { COMMUNITY_FORMAT, COMMUNITY_NOTICE_VERSION, CommunityStore, communitySummary, findSensitiveData, validateCommunitySubmission } from "../src/community.js";
import { createGateway } from "../src/server.js";

const silentLog = { info() {}, warn() {}, error() {}, log() {} };

const BASE_CONFIG = {
  host: "127.0.0.1",
  port: 0,
  token: "",
  llm: {
    mode: "mock",
    ollamaUrl: "http://127.0.0.1:11434",
    model: "qwen2.5:7b",
    temperature: 0.8,
    timeoutMs: 5000,
    openaiUrl: "https://api.openai.com/v1",
    openaiModel: "gpt-4o-mini",
    geminiUrl: "https://generativelanguage.googleapis.com/v1beta",
    geminiModel: "gemini-2.0-flash"
  },
  tts: { enabled: false },
  responseTtlMs: 60000,
  maxBodyBytes: 1024 * 1024,
  debug: false
};

function minimalPack(overrides = {}) {
  return {
    format: "orbe-pack",
    schemaVersion: 1,
    id: "luna",
    name: "Luna",
    version: "1.0.0",
    author: "DuckGuy594",
    description: "Uma companheira curiosa para testar o envio da comunidade.",
    license: "CC-BY-4.0",
    language: "pt_br",
    tags: ["fantasia"],
    personas: [
      {
        name: "Luna",
        tagline: "Curiosa e afetuosa.",
        systemPrompt: "Você é Luna, uma companheira curiosa.",
        greeting: "Oi! O que vamos fazer hoje?"
      }
    ],
    ...overrides
  };
}

function submissionRecord(overrides = {}) {
  return {
    format: COMMUNITY_FORMAT,
    schemaVersion: 1,
    noticeVersion: COMMUNITY_NOTICE_VERSION,
    id: "sub_test_abc123",
    createdAt: Date.now(),
    notes: "Pacote de teste com uma persona em português para a curadoria revisar.",
    declarations: { ownership: true, responsibility: true, sfw: true },
    pack: minimalPack(),
    ...overrides
  };
}

function tempStore(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "orbe-community-"));
  const store = new CommunityStore(dir, silentLog, options);
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { dir, store };
}

async function startGateway(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "orbe-community-api-"));
  const gateway = createGateway(BASE_CONFIG, { log: silentLog, dataDir });
  t.after(async () => {
    await gateway.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });
  await new Promise((resolve, reject) => {
    gateway.server.once("error", reject);
    gateway.server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = gateway.server.address();
  return { gateway, dataDir, baseUrl: `http://127.0.0.1:${port}` };
}

function apiFetch(baseUrl, pathname, options = {}) {
  return fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers: {
      "x-orbe-ui": "1",
      "content-type": "application/json",
      ...(options.headers ?? {})
    }
  });
}

test("envio válido normaliza notas e mantém o pacote validado", () => {
  const result = validateCommunitySubmission(submissionRecord({ notes: "  Uma descrição longa o bastante para a curadoria revisar.  " }));
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.submission.notes, "Uma descrição longa o bastante para a curadoria revisar.");
  assert.equal(result.submission.pack.id, "luna");
  assert.deepEqual(result.submission.declarations, {
    ownership: true,
    responsibility: true,
    sfw: true
  });
});

test("envio recusa declarações ausentes, notas curtas e schema futuro", () => {
  const missing = validateCommunitySubmission(submissionRecord({
    declarations: { ownership: true }
  }));
  assert.equal(missing.ok, false);
  assert.deepEqual(missing.errors.map((error) => error.path).sort(), [
    "declarations.responsibility",
    "declarations.sfw"
  ]);

  const short = validateCommunitySubmission(submissionRecord({ notes: "curta" }));
  assert.equal(short.ok, false);
  assert.ok(short.errors.some((error) => error.path === "notes"));

  const future = validateCommunitySubmission(submissionRecord({ schemaVersion: 2 }));
  assert.equal(future.ok, false);
  assert.ok(future.errors.some((error) => /versão mais nova/.test(error.message)));
});

test("resumo avisa sobre possíveis dados sensíveis sem bloquear o envio", () => {
  const clean = validateCommunitySubmission(submissionRecord());
  assert.equal(clean.ok, true);
  assert.deepEqual(findSensitiveData(clean.submission), []);

  const windowsPath = ["C:", "Users", "example", "Orbe"].join("\\");
  const fakeKey = ["sk", "abcdefghijklmnopqrstuvwx1234"].join("-");
  const risky = validateCommunitySubmission(submissionRecord({
    notes: `Contato: luna@example.com e teste com a chave ${fakeKey}.`,
    pack: minimalPack({
      description: `Configuração em ${windowsPath} com webhook https://discord.com/api/webhooks/123/abc.`
    })
  }));
  assert.equal(risky.ok, true);
  assert.deepEqual(findSensitiveData(risky.submission), ["email", "windowsPath", "apiKey", "webhook"]);

  const summary = communitySummary(risky.submission);
  assert.deepEqual(summary.warnings, ["email", "windowsPath", "apiKey", "webhook"]);
  assert.equal("personas" in summary.pack, false);

  const otherSecrets = findSensitiveData({
    notes: [
      "-----BEGIN ENCRYPTED PRIVATE KEY-----",
      "Authorization: Bearer abcdefghijklmnopqrstuvwx123456",
      "client_secret = abcdefghijklmnopqrstuvwx123456"
    ].join("\n"),
    pack: minimalPack()
  });
  assert.deepEqual(otherSecrets, ["privateKey", "token", "secret"]);
});

test("histórico local cria, lista, exporta e remove envios", (t) => {
  const { dir, store } = tempStore(t);
  const summary = store.create({
    pack: minimalPack(),
    notes: "Uma persona em português com licença aberta para a curadoria.",
    declarations: { ownership: true, responsibility: true, sfw: true }
  });

  assert.match(summary.id, /^sub_/);
  assert.equal(summary.pack.name, "Luna");
  assert.equal(summary.pack.counts.personas, 1);
  assert.equal("personas" in summary.pack, false);

  const files = fs.readdirSync(path.join(dir, "community", "submissions"));
  assert.deepEqual(files, [`${summary.id}.json`]);

  const listed = store.list();
  assert.equal(listed.length, 1);
  assert.equal(listed[0].id, summary.id);

  const stored = store.get(summary.id);
  assert.equal(stored.format, COMMUNITY_FORMAT);
  assert.equal(stored.pack.id, "luna");

  const exported = JSON.parse(store.exportSubmission(summary.id));
  assert.equal(exported.id, summary.id);
  assert.equal(exported.pack.name, "Luna");

  const pack = JSON.parse(store.exportPack(summary.id));
  assert.equal(pack.format, "orbe-pack");
  assert.equal(pack.id, "luna");

  assert.equal(store.remove(summary.id), true);
  assert.equal(store.remove(summary.id), false);
  assert.deepEqual(store.list(), []);
});

test("histórico recusa id inseguro, pacote inválido e limite", (t) => {
  const { store } = tempStore(t, { limit: 1 });
  assert.throws(() => store.get("../profiles"), /não encontrado/);
  assert.equal(store.get("sub_inexistente"), null);

  assert.throws(() => store.create({
    pack: minimalPack({ format: "outro-formato" }),
    notes: "Uma persona em português com licença aberta para a curadoria.",
    declarations: { ownership: true, responsibility: true, sfw: true }
  }), /Envio inválido/);
  assert.deepEqual(store.list(), []);

  store.create({
    pack: minimalPack(),
    notes: "Uma persona em português com licença aberta para a curadoria.",
    declarations: { ownership: true, responsibility: true, sfw: true }
  });
  assert.throws(() => store.create({
    pack: minimalPack({ id: "mira" }),
    notes: "Outra persona em português com licença aberta para a curadoria.",
    declarations: { ownership: true, responsibility: true, sfw: true }
  }), /Limite de 1/);
});

test("API da comunidade prepara, lista, exporta e exclui envios", async (t) => {
  const { baseUrl } = await startGateway(t);

  const createdPack = await apiFetch(baseUrl, "/api/packs", {
    method: "POST",
    body: JSON.stringify(minimalPack())
  });
  assert.equal(createdPack.status, 201);

  const empty = await apiFetch(baseUrl, "/api/community");
  assert.equal(empty.status, 200);
  const emptyData = await empty.json();
  assert.equal(emptyData.format, COMMUNITY_FORMAT);
  assert.equal(emptyData.schemaVersion, 1);
  assert.equal(emptyData.noticeVersion, COMMUNITY_NOTICE_VERSION);
  assert.deepEqual(emptyData.submissions, []);
  assert.equal(emptyData.stats.prepared, 0);

  const missing = await apiFetch(baseUrl, "/api/community/submissions", {
    method: "POST",
    body: JSON.stringify({
      packId: "luna",
      notes: "Uma persona em português com licença aberta para a curadoria.",
      noticeVersion: COMMUNITY_NOTICE_VERSION,
      declarations: { ownership: true }
    })
  });
  assert.equal(missing.status, 400);
  const missingData = await missing.json();
  assert.deepEqual(missingData.errors.map((error) => error.path).sort(), [
    "declarations.responsibility",
    "declarations.sfw"
  ]);

  const invalidPack = await apiFetch(baseUrl, "/api/community/submissions", {
    method: "POST",
    body: JSON.stringify({
      packId: "nao-existe",
      notes: "Uma persona em português com licença aberta para a curadoria.",
      noticeVersion: COMMUNITY_NOTICE_VERSION,
      declarations: { ownership: true, responsibility: true, sfw: true }
    })
  });
  assert.equal(invalidPack.status, 404);

  const created = await apiFetch(baseUrl, "/api/community/submissions", {
    method: "POST",
    body: JSON.stringify({
      packId: "luna",
      notes: "Uma persona em português com licença aberta para a curadoria.",
      noticeVersion: COMMUNITY_NOTICE_VERSION,
      declarations: { ownership: true, responsibility: true, sfw: true }
    })
  });
  assert.equal(created.status, 201);
  const createdData = await created.json();
  assert.match(createdData.submission.id, /^sub_/);
  assert.equal(createdData.submission.pack.id, "luna");
  assert.equal("personas" in createdData.submission.pack, false);

  const listed = await (await apiFetch(baseUrl, "/api/community")).json();
  assert.equal(listed.submissions.length, 1);
  assert.equal(listed.stats.prepared, 1);
  assert.equal(listed.stats.limit, 40);

  const full = await apiFetch(baseUrl, `/api/community/submissions/${createdData.submission.id}`);
  assert.equal(full.status, 200);
  assert.equal((await full.json()).submission.pack.name, "Luna");

  const exported = await apiFetch(baseUrl, `/api/community/submissions/${createdData.submission.id}/export`);
  assert.equal(exported.status, 200);
  assert.match(exported.headers.get("content-disposition"), /\.json/);
  assert.equal((await exported.json()).format, COMMUNITY_FORMAT);

  const packDownload = await apiFetch(baseUrl, `/api/community/submissions/${createdData.submission.id}/pack`);
  assert.equal(packDownload.status, 200);
  assert.match(packDownload.headers.get("content-disposition"), /luna\.orbe/);
  assert.equal((await packDownload.json()).format, "orbe-pack");

  const removed = await apiFetch(baseUrl, `/api/community/submissions/${createdData.submission.id}`, {
    method: "DELETE"
  });
  assert.equal(removed.status, 200);
  assert.deepEqual((await (await apiFetch(baseUrl, "/api/community")).json()).submissions, []);
});

test("API da comunidade expõe avisos locais sem recusar o envio", async (t) => {
  const { baseUrl } = await startGateway(t);

  const createdPack = await apiFetch(baseUrl, "/api/packs", {
    method: "POST",
    body: JSON.stringify(minimalPack())
  });
  assert.equal(createdPack.status, 201);

  const windowsPath = ["C:", "Users", "example", "Orbe"].join("\\");
  const created = await apiFetch(baseUrl, "/api/community/submissions", {
    method: "POST",
    body: JSON.stringify({
      packId: "luna",
      notes: `Dúvidas com luna@example.com; revise o caminho ${windowsPath} antes da curadoria.`,
      noticeVersion: COMMUNITY_NOTICE_VERSION,
      declarations: { ownership: true, responsibility: true, sfw: true }
    })
  });
  assert.equal(created.status, 201);
  const createdData = await created.json();
  assert.deepEqual(createdData.submission.warnings, ["email", "windowsPath"]);

  const listed = await (await apiFetch(baseUrl, "/api/community")).json();
  assert.deepEqual(listed.submissions[0].warnings, ["email", "windowsPath"]);
});
