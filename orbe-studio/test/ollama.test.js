import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

import { OllamaManager, cleanModelName, keepAlivePayload, normalizeKeepAlive, normalizeOllamaModels } from "../src/ollama.js";

const silentLog = { info() {}, warn() {}, error() {}, log() {} };

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : null));
    req.on("error", reject);
  });
}

async function fakeOllama(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

function tempModelsDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "orbe-ollama-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("valida nomes de modelo e keep_alive", () => {
  assert.equal(cleanModelName("qwen2.5:3b"), "qwen2.5:3b");
  assert.equal(cleanModelName("library/llama3.2:latest"), "library/llama3.2:latest");
  assert.equal(cleanModelName("modelo com espaço"), "");
  assert.equal(cleanModelName("../fora"), "");
  assert.equal(cleanModelName(""), "");
  assert.equal(normalizeKeepAlive("10m"), "10m");
  assert.equal(normalizeKeepAlive("-1"), "-1");
  assert.equal(normalizeKeepAlive("0"), "0");
  assert.equal(normalizeKeepAlive("30s"), "30s");
  assert.equal(normalizeKeepAlive("2h"), "2h");
  assert.equal(normalizeKeepAlive("para sempre"), "");
  // O Ollama só aceita -1 e 0 como número; texto devolve erro de duração.
  assert.equal(keepAlivePayload("-1"), -1);
  assert.equal(keepAlivePayload("0"), 0);
  assert.equal(keepAlivePayload("30m"), "30m");
  assert.equal(keepAlivePayload(""), undefined);
});

test("normaliza modelos do Ollama em ordem", () => {
  const models = normalizeOllamaModels([
    { name: "z:1b", size: 10, details: { parameter_size: "1B" } },
    { name: "a:3b", size: 20, details: { quantization_level: "Q4" } },
    { name: "" }
  ]);
  assert.deepEqual(models.map((model) => model.name), ["a:3b", "z:1b"]);
  assert.equal(models[0].quantization, "Q4");
  assert.equal(models[1].parameterSize, "1B");
});

test("status lê versão, modelos, modelos carregados e disco", async (t) => {
  const modelsDir = tempModelsDir(t);
  const fake = await fakeOllama(async (req, res) => {
    if (req.url === "/api/version") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ version: "0.5.4" }));
    }
    if (req.url === "/api/tags") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({
        models: [
          { name: "qwen2.5:3b", size: 1900000000, details: { parameter_size: "3B", quantization_level: "Q4_K_M", family: "qwen2" } },
          { name: "llama3.2:3b", size: 2000000000, details: {} }
        ]
      }));
    }
    if (req.url === "/api/ps") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({
        models: [{ name: "qwen2.5:3b", size: 2500000000, size_vram: 0, expires_at: "2026-12-05T12:00:00Z" }]
      }));
    }
    res.writeHead(404);
    res.end();
  });
  t.after(fake.close);

  const manager = new OllamaManager({ url: fake.url, log: silentLog, modelsDir });
  const status = await manager.status({ refresh: true });
  assert.equal(status.online, true);
  assert.equal(status.version, "0.5.4");
  assert.equal(status.models.length, 2);
  assert.equal(status.loaded.length, 1);
  assert.equal(status.disk.modelsBytes, 3900000000);
  assert.equal(status.disk.modelsCount, 2);
  assert.equal(status.disk.path, modelsDir);
  assert.ok(status.disk.freeBytes >= 0);
});

test("status offline devolve erro amigável", async () => {
  const manager = new OllamaManager({
    url: "http://127.0.0.1:1",
    log: silentLog,
    sleep: async () => {}
  });
  const status = await manager.status({ refresh: true });
  assert.equal(status.online, false);
  assert.match(status.error, /conectar|indisponível|respondeu/i);
  assert.deepEqual(status.models, []);
});

test("pull lê NDJSON e agrega o progresso por camada", async (t) => {
  let received;
  const fake = await fakeOllama(async (req, res) => {
    assert.equal(req.url, "/api/pull");
    received = await readBody(req);
    res.writeHead(200, { "content-type": "application/x-ndjson" });
    const lines = [
      { status: "pulling manifest" },
      { status: "downloading", digest: "sha256:a", total: 100, completed: 40 },
      { status: "downloading", digest: "sha256:a", total: 100, completed: 100 },
      { status: "verifying sha256 digest" },
      { status: "success" }
    ];
    for (const line of lines) res.write(`${JSON.stringify(line)}\n`);
    res.end();
  });
  t.after(fake.close);

  const manager = new OllamaManager({ url: fake.url, log: silentLog });
  const events = [];
  const result = await manager.pull("qwen2.5:3b", { onProgress: (event) => events.push(event) });

  assert.deepEqual(received, { name: "qwen2.5:3b", stream: true });
  assert.equal(result.ok, true);
  assert.equal(result.model, "qwen2.5:3b");
  assert.equal(result.status, "success");
  assert.equal(result.bytes, 100);
  assert.equal(events[0].percent, null);
  assert.equal(events[1].percent, 40);
  assert.equal(events[2].percent, 100);
  assert.equal(events.at(-1).status, "success");
});

test("pull recusa nome inválido e download simultâneo", async (t) => {
  const fake = await fakeOllama(async (req, res) => {
    res.writeHead(200, { "content-type": "application/x-ndjson" });
    res.write(`${JSON.stringify({ status: "downloading", digest: "sha256:a", total: 100, completed: 10 })}\n`);
    // Mantém aberto para o segundo pull encontrar o primeiro em andamento.
    setTimeout(() => res.end(`${JSON.stringify({ status: "success" })}\n`), 250);
  });
  t.after(fake.close);

  const manager = new OllamaManager({ url: fake.url, log: silentLog });
  await assert.rejects(() => manager.pull("../fora"), (error) => error.status === 400);

  const first = manager.pull("qwen2.5:3b");
  await new Promise((resolve) => setTimeout(resolve, 50));
  await assert.rejects(() => manager.pull("llama3.2:3b"), (error) => error.status === 409);
  await first;
});

test("remove envia DELETE com o nome do modelo", async (t) => {
  let received;
  let method;
  const fake = await fakeOllama(async (req, res) => {
    method = req.method;
    received = await readBody(req);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({}));
  });
  t.after(fake.close);

  const manager = new OllamaManager({ url: fake.url, log: silentLog });
  const result = await manager.remove("qwen2.5:3b");
  assert.equal(method, "DELETE");
  assert.deepEqual(received, { name: "qwen2.5:3b" });
  assert.deepEqual(result, { ok: true, model: "qwen2.5:3b" });
});

test("benchmark calcula tokens por segundo e mantém o keep_alive", async (t) => {
  const bodies = [];
  const fake = await fakeOllama(async (req, res) => {
    bodies.push(await readBody(req));
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      response: "Azul.",
      eval_count: 10,
      eval_duration: 1000000000,
      prompt_eval_count: 5,
      prompt_eval_duration: 500000000,
      load_duration: 200000000
    }));
  });
  t.after(fake.close);

  const manager = new OllamaManager({ url: fake.url, log: silentLog });
  const result = await manager.benchmark("qwen2.5:3b", { runs: 2, keepAlive: "5m" });

  assert.equal(result.ok, true);
  assert.equal(result.runs.length, 2);
  assert.equal(result.runs[0].tokensPerSecond, 10);
  assert.equal(result.runs[0].promptTokensPerSecond, 10);
  assert.equal(result.runs[0].loadMs, 200);
  assert.equal(result.summary.averageTokensPerSecond, 10);
  assert.equal(result.summary.bestTokensPerSecond, 10);
  assert.equal(result.summary.firstLoadMs, 200);
  assert.equal(bodies[0].keep_alive, "5m");
  assert.equal(bodies[0].options.num_predict, 48);

  await manager.benchmark("qwen2.5:3b", { runs: 1, keepAlive: "-1" });
  assert.equal(bodies.at(-1).keep_alive, -1);
});

test("unload pede keep_alive 0", async (t) => {
  let received;
  const fake = await fakeOllama(async (req, res) => {
    received = await readBody(req);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ done: true }));
  });
  t.after(fake.close);

  const manager = new OllamaManager({ url: fake.url, log: silentLog });
  const result = await manager.unload("qwen2.5:3b");
  assert.deepEqual(received, { model: "qwen2.5:3b", keep_alive: 0 });
  assert.deepEqual(result, { ok: true, model: "qwen2.5:3b" });
});

test("start sem executável explica como instalar", async () => {
  const manager = new OllamaManager({
    url: "http://127.0.0.1:1",
    log: silentLog,
    platform: "linux",
    env: { PATH: "" },
    sleep: async () => {}
  });
  const result = await manager.start();
  assert.equal(result.ok, false);
  assert.match(result.error, /não encontrado|OLLAMA_EXE/i);
});

test("stop sem processo gerenciado não mata o Ollama do usuário", async () => {
  const manager = new OllamaManager({ url: "http://127.0.0.1:1", log: silentLog });
  const result = await manager.stop();
  assert.equal(result.ok, false);
  assert.equal(result.managed, false);
  assert.match(result.error, /não foi iniciado pelo Orbe Studio/i);
});
