import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

import { AgentStore } from "../src/agents.js";
import { createBackup, hasRestoreSections, mergeBackupForRestore, normalizeRestoreSections, summarizeBackup, validateBackup } from "../src/backup.js";
import { loadConfig } from "../src/config.js";
import { buildSystemPrompt, createLlm } from "../src/llm.js";
import { MetricsStore } from "../src/metrics.js";
import { MEMORY_MAX_CHARS, foldHistory } from "../src/memory.js";
import { autoThreadCount, presetList, resolveLlmSettings } from "../src/presets.js";
import { ProfileStore } from "../src/profiles.js";
import { buildStreamLine, isNegatedAnimationRequest, normalizeModelOutput, parseJsonLoose, trimSentences, withAnimationFallback } from "../src/protocol.js";
import { SecretsStore } from "../src/secrets.js";
import { GATEWAY_VERSION, createGateway, parseRoute } from "../src/server.js";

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

async function startGateway(overrides = {}, options = {}) {
  const config = {
    ...BASE_CONFIG,
    ...overrides,
    llm: { ...BASE_CONFIG.llm, ...(overrides.llm ?? {}) }
  };
  const dataDir = options.dataDir ?? fs.mkdtempSync(path.join(os.tmpdir(), "jennyai-gateway-"));
  const ownsDataDir = !options.dataDir;
  const gateway = createGateway(config, { log: silentLog, ...options, dataDir });
  const originalClose = gateway.close.bind(gateway);
  gateway.close = async () => {
    await originalClose();
    if (ownsDataDir) fs.rmSync(dataDir, { recursive: true, force: true });
  };
  await new Promise((resolve, reject) => {
    gateway.server.once("error", reject);
    gateway.server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = gateway.server.address();
  return { gateway, dataDir, baseUrl: `http://127.0.0.1:${port}` };
}

function postJson(url, body, headers = {}) {
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body)
  });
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

async function openStream(baseUrl, game = "minecraft") {
  const controller = new AbortController();
  const response = await fetch(`${baseUrl}/v1/npc/games/${game}/npcs/responses`, {
    signal: controller.signal
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /application\/x-json-stream/);
  return { reader: response.body.getReader(), controller };
}

function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function readLine(reader, timeoutMs = 3000) {
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await withTimeout(
      reader.read(),
      timeoutMs,
      "timeout esperando uma linha do stream"
    );
    if (done) throw new Error("o stream terminou antes da resposta");
    buffer += decoder.decode(value, { stream: true });
    const index = buffer.indexOf("\n");
    if (index < 0) continue;
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (line) return line;
  }
}

async function readNdjson(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const events = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index;
    while ((index = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (line) events.push(JSON.parse(line));
    }
  }
  const rest = buffer.trim();
  if (rest) events.push(JSON.parse(rest));
  return events;
}

async function waitFor(predicate, timeoutMs = 1000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("condição não atendida dentro do prazo");
}

async function waitForHealth(baseUrl, predicate, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const health = await (await fetch(`${baseUrl}/health`)).json();
    if (predicate(health)) return health;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("health não atingiu a condição dentro do prazo");
}

test("config carrega padrões, arquivo e variáveis de ambiente", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jennyai-gateway-"));
  try {
    fs.writeFileSync(
      path.join(dir, "config.json"),
      JSON.stringify({ port: 4555, llm: { mode: "ollama" } })
    );
    const config = loadConfig({ GATEWAY_TOKEN: "segredo", LLM_MODE: "mock" }, dir);
    assert.equal(config.port, 4555);
    assert.equal(config.token, "segredo");
    assert.equal(config.llm.mode, "mock");
    assert.equal(config.llm.temperature, 0.8);
    assert.equal(config.debug, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("AgentStore limita o histórico às mensagens mais recentes", () => {
  const store = new AgentStore();
  const agent = store.spawn({ name: "Jenny" });
  for (let i = 0; i < 30; i++) store.remember(agent.id, "user", `msg ${i}`);
  assert.equal(agent.history.length, 24);
  assert.equal(agent.history[0].content, "msg 6");
});

test("parseJsonLoose aceita JSON cercado de texto", () => {
  assert.deepEqual(parseJsonLoose('claro: {"message":"oi"} fim'), { message: "oi" });
  assert.equal(parseJsonLoose("sem json aqui"), null);
  assert.equal(parseJsonLoose(""), null);
});

test("normalizeModelOutput filtra ferramentas e preenche spoken_text", () => {
  const agent = {
    commands: [{ name: "play_animation" }, { name: "stop_animation" }]
  };
  const result = normalizeModelOutput(
    {
      message: "Oi, tudo bem?",
      command: [
        { name: "play_animation", arguments: '{"animation":"wave"}' },
        { name: "comando_inventado", arguments: {} }
      ]
    },
    agent
  );
  assert.deepEqual(result, {
    message: "Oi, tudo bem?",
    command: [
      {
        name: "play_animation",
        arguments: { animation: "wave", spoken_text: "Oi, tudo bem?" }
      }
    ]
  });
});

test("normalizeModelOutput valida animações contra a lista do spawn", () => {
  const agent = {
    commands: [
      {
        name: "play_animation",
        parameters: { properties: { animation: { enum: ["wave", "sit"] } } }
      }
    ]
  };
  const result = normalizeModelOutput(
    {
      message: "",
      command: [
        { name: "play_animation", arguments: { animation: "WAVE", spoken_text: "Oi!" } },
        { name: "play_animation", arguments: { animation: "explode", spoken_text: "Tchau!" } }
      ]
    },
    agent
  );
  assert.equal(result.message, "Oi!");
  assert.deepEqual(result.command, [
    { name: "play_animation", arguments: { animation: "wave", spoken_text: "Oi!" } }
  ]);

  assert.deepEqual(
    normalizeModelOutput(
      { command: [{ name: "play_animation", arguments: { spoken_text: "Sem animação." } }] },
      agent
    ),
    { message: "Sem animação.", command: [] }
  );
});

test("normalizeModelOutput mantém a fala quando não há comando válido", () => {
  const agent = { commands: [] };
  assert.deepEqual(normalizeModelOutput("  Olá  ", agent), { message: "Olá", command: [] });
  assert.deepEqual(normalizeModelOutput({ command: [{ name: "play_animation" }] }, agent), {
    message: "Desculpe, me distraí por um instante. Pode repetir?",
    command: []
  });
});

test("normalizeModelOutput troca respostas meta por fala de recuperação", () => {
  const agent = {
    systemPrompt: "Responda em português do Brasil.",
    commands: [{ name: "play_animation" }]
  };

  const meta = normalizeModelOutput(
    {
      message: "complete spoken reply in the requested language",
      command: [
        { name: "play_animation", arguments: { animation: "wave", spoken_text: "spoken_text" } }
      ]
    },
    agent
  );
  assert.equal(meta.message, "Desculpe, me distraí por um instante. Pode repetir?");
  assert.equal(meta.command[0].arguments.spoken_text, meta.message);

  const rescued = normalizeModelOutput(
    {
      message: "complete spoken reply in the requested language",
      command: [
        { name: "play_animation", arguments: { animation: "wave", spoken_text: "Oi, tudo bem?" } }
      ]
    },
    agent
  );
  assert.equal(rescued.message, "Oi, tudo bem?");
  assert.equal(rescued.command[0].arguments.spoken_text, "Oi, tudo bem?");
});

test("normalizeModelOutput remove pontuação solta no começo da fala", () => {
  assert.deepEqual(normalizeModelOutput({ message: "? ? E tu?" }, { commands: [] }), {
    message: "E tu?",
    command: []
  });
});

test("normalizeModelOutput corta a fala e o spoken_text em duas frases", () => {
  const agent = {
    commands: [
      {
        name: "play_animation",
        parameters: { properties: { animation: { enum: ["wave"] }, spoken_text: {} } }
      }
    ]
  };
  assert.deepEqual(
    normalizeModelOutput(
      {
        message: "Oi, Alex! A horta está bonita. Vamos colher cenouras. Depois conversamos.",
        command: [
          {
            name: "play_animation",
            arguments: {
              animation: "wave",
              spoken_text: "Oi, Alex! A horta está bonita. Vamos colher cenouras. Depois conversamos."
            }
          }
        ]
      },
      agent
    ),
    {
      message: "Oi, Alex! A horta está bonita.",
      command: [
        {
          name: "play_animation",
          arguments: { animation: "wave", spoken_text: "Oi, Alex! A horta está bonita." }
        }
      ]
    }
  );
});

test("trimSentences não quebra decimais nem mexe em falas curtas", () => {
  assert.equal(trimSentences("Custa 3.5 moedas. É barato. Leve duas."), "Custa 3.5 moedas. É barato.");
  assert.equal(trimSentences("Oi! Tudo bem?"), "Oi! Tudo bem?");
});

test("isNegatedAnimationRequest reconhece negativas sem bloquear pedidos", () => {
  assert.equal(isNegatedAnimationRequest("Não dance agora."), true);
  assert.equal(isNegatedAnimationRequest("Para de dançar!"), true);
  assert.equal(isNegatedAnimationRequest("Don't dance now."), true);
  assert.equal(isNegatedAnimationRequest("Não estou triste, dance comigo!"), false);
});

test("normalizeModelOutput aceita formatos alternativos de chamada", () => {
  const agent = {
    commands: [
      {
        name: "play_animation",
        parameters: {
          properties: {
            animation: { enum: ["wave", "fortnite"] },
            spoken_text: {}
          }
        }
      }
    ]
  };
  const expected = {
    message: "Oi!",
    command: [
      { name: "play_animation", arguments: { animation: "wave", spoken_text: "Oi!" } }
    ]
  };
  assert.deepEqual(
    normalizeModelOutput(
      { message: "Oi!", command: [{ animation: "wave", spoken_text: "Oi!" }] },
      agent
    ),
    expected
  );
  assert.deepEqual(
    normalizeModelOutput(
      { message: "Oi!", command: [{ name: "play_animation", animation: "wave", spoken_text: "Oi!" }] },
      agent
    ),
    expected
  );
  assert.deepEqual(
    normalizeModelOutput(
      {
        message: "Oi!",
        command: [
          { function: { name: "play_animation", arguments: { animation: "wave", spoken_text: "Oi!" } } }
        ]
      },
      agent
    ),
    expected
  );
  assert.deepEqual(
    normalizeModelOutput(
      { message: "Oi!", command: [{ play_animation: { animation: "wave", spoken_text: "Oi!" } }] },
      agent
    ),
    expected
  );
});

test("normalizeModelOutput preserva a fala de argumentos soltos inválidos", () => {
  const agent = {
    commands: [
      {
        name: "play_animation",
        parameters: { properties: { animation: { enum: ["wave"] }, spoken_text: {} } }
      }
    ]
  };
  assert.deepEqual(
    normalizeModelOutput(
      { message: "", command: [{ animation: "explode", spoken_text: "Tchau!" }] },
      agent
    ),
    { message: "Tchau!", command: [] }
  );
});

test("prompt de animação fica no fim e no idioma da personagem", () => {
  const commands = [
    {
      name: "play_animation",
      parameters: { properties: { animation: { enum: ["wave"] }, spoken_text: {} } }
    }
  ];
  const pt = buildSystemPrompt({
    name: "Jenny",
    shortName: "Jenny",
    systemPrompt: "Você é Jenny. Responda em português do Brasil.",
    commands
  });
  assert.match(pt, /Quando o jogador cumprimentar você/);
  assert.ok(pt.trimEnd().endsWith("combinar com a fala."));

  const en = buildSystemPrompt({
    name: "Jenny",
    shortName: "Jenny",
    systemPrompt: "You are Jenny. Answer in English.",
    commands
  });
  assert.match(en, /When the player greets you/);
  assert.ok(en.trimEnd().endsWith("clearly fits the line."));
});

test("withAnimationFallback cobre cumprimento e despedida sem duplicar comando", () => {
  const agent = {
    commands: [
      {
        name: "play_animation",
        parameters: { properties: { animation: { enum: ["wave", "wave_idle"] }, spoken_text: {} } }
      }
    ]
  };
  assert.deepEqual(
    withAnimationFallback({ message: "Oi!", command: [] }, agent, "Oi, Jenny!"),
    {
      message: "Oi!",
      command: [{ name: "play_animation", arguments: { animation: "wave", spoken_text: "Oi!" } }]
    }
  );
  assert.deepEqual(
    withAnimationFallback({ message: "Tchau!", command: [] }, agent, "Tchau, Jenny!"),
    {
      message: "Tchau!",
      command: [{ name: "play_animation", arguments: { animation: "wave_idle", spoken_text: "Tchau!" } }]
    }
  );
  const existing = {
    message: "Oi!",
    command: [{ name: "play_animation", arguments: { animation: "wave", spoken_text: "Oi!" } }]
  };
  assert.deepEqual(withAnimationFallback(existing, agent, "Oi!"), existing);
  assert.deepEqual(
    withAnimationFallback(
      { message: "Oi!", command: [] },
      { commands: [{ name: "play_animation", parameters: { properties: { animation: { enum: ["sit"] } } } }] },
      "Oi!"
    ),
    { message: "Oi!", command: [] }
  );
  assert.deepEqual(
    withAnimationFallback({ message: "Oi!", command: [] }, { commands: [] }, "Oi!"),
    { message: "Oi!", command: [] }
  );
});

test("withAnimationFallback atende pedidos explícitos e respeita negação", () => {
  const agent = {
    commands: [
      {
        name: "play_animation",
        parameters: {
          properties: { animation: { enum: ["wave", "wave_idle", "fortnite", "fhappy"] }, spoken_text: {} }
        }
      }
    ]
  };
  const fallback = (message, userMessage) => withAnimationFallback({ message, command: [] }, agent, userMessage);

  assert.deepEqual(fallback("Tchauzinho!", "Dá um tchauzinho para mim!"), {
    message: "Tchauzinho!",
    command: [{ name: "play_animation", arguments: { animation: "wave", spoken_text: "Tchauzinho!" } }]
  });
  assert.deepEqual(fallback("Vamos dançar!", "Dance para mim!"), {
    message: "Vamos dançar!",
    command: [{ name: "play_animation", arguments: { animation: "fortnite", spoken_text: "Vamos dançar!" } }]
  });
  assert.deepEqual(fallback("Eba!", "Comemore comigo!"), {
    message: "Eba!",
    command: [{ name: "play_animation", arguments: { animation: "fhappy", spoken_text: "Eba!" } }]
  });
  assert.deepEqual(fallback("Tudo bem.", "Não quero dançar agora."), { message: "Tudo bem.", command: [] });
  assert.deepEqual(fallback("Tudo bem.", "Não vou dançar agora."), { message: "Tudo bem.", command: [] });
  assert.deepEqual(fallback("Tudo bem.", "Para de dançar!"), { message: "Tudo bem.", command: [] });
  assert.deepEqual(fallback("Tudo bem.", "Don't dance now."), { message: "Tudo bem.", command: [] });
  assert.deepEqual(fallback("Tudo bem.", "I won't dance now."), { message: "Tudo bem.", command: [] });
  assert.deepEqual(fallback("Então vem!", "Não estou triste, dance comigo!"), {
    message: "Então vem!",
    command: [{ name: "play_animation", arguments: { animation: "fortnite", spoken_text: "Então vem!" } }]
  });
  // Mesmo que o modelo insista e devolva o gesto, a negativa remove o comando.
  assert.deepEqual(
    withAnimationFallback(
      {
        message: "Vamos dançar!",
        command: [{ name: "play_animation", arguments: { animation: "fortnite", spoken_text: "Vamos dançar!" } }]
      },
      agent,
      "Não dance agora."
    ),
    { message: "Vamos dançar!", command: [] }
  );
});

test("withAnimationFallback troca onda por dança quando o contexto pede", () => {
  const agent = {
    commands: [
      {
        name: "play_animation",
        parameters: {
          properties: { animation: { enum: ["wave", "wave_idle", "fortnite", "fhappy"] }, spoken_text: {} }
        }
      }
    ]
  };
  const wave = {
    message: "Vamos lá!",
    command: [{ name: "play_animation", arguments: { animation: "wave_idle", spoken_text: "Vamos lá!" } }]
  };
  const fortnite = {
    message: "Vamos lá!",
    command: [{ name: "play_animation", arguments: { animation: "fortnite", spoken_text: "Vamos lá!" } }]
  };

  // Pedido explícito: o modelo escolheu wave_idle, mas o pedido é dança.
  assert.deepEqual(withAnimationFallback(wave, agent, "Dance para mim!"), fortnite);

  // Aceite depois de um convite da própria personagem.
  const proposal = [
    { role: "user", content: "Steve: Oi" },
    { role: "assistant", content: "Que tal dançarmos?" },
    { role: "user", content: "Steve: Sim" }
  ];
  assert.deepEqual(withAnimationFallback(wave, agent, "Sim", { history: proposal }), fortnite);
  assert.deepEqual(withAnimationFallback({ message: "Bora!", command: [] }, agent, "Sim", { history: proposal }), {
    message: "Bora!",
    command: [{ name: "play_animation", arguments: { animation: "fortnite", spoken_text: "Bora!" } }]
  });

  // Sem convite de dança, "Sim" não vira dança.
  assert.deepEqual(
    withAnimationFallback(wave, agent, "Sim", {
      history: [{ role: "assistant", content: "Quer minerar?" }]
    }),
    wave
  );

  // Negação continua bloqueando qualquer fallback.
  assert.deepEqual(
    withAnimationFallback({ message: "Tudo bem.", command: [] }, agent, "Não dance", { history: proposal }),
    { message: "Tudo bem.", command: [] }
  );
});

test("normalizeModelOutput remove auto-vocativo sem quebrar autoapresentação", () => {
  const agent = { name: "Jenny", shortName: "Jenny", commands: [] };
  assert.equal(normalizeModelOutput({ message: "Vamos lá, Jenny!", command: [] }, agent).message, "Vamos lá!");
  assert.equal(normalizeModelOutput({ message: "Jenny, você viu isso?", command: [] }, agent).message, "Você viu isso?");
  assert.equal(normalizeModelOutput({ message: "Oi, Jenny!", command: [] }, agent).message, "Oi!");
  assert.equal(normalizeModelOutput({ message: "Eu sou a Jenny.", command: [] }, agent).message, "Eu sou a Jenny.");
});

test("adaptador Ollama envia histórico e lê JSON", async (t) => {
  let received;
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      received = JSON.parse(body);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          message: { content: JSON.stringify({ message: "Resposta do Ollama", command: [] }) }
        })
      );
    });
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const llm = createLlm(
    {
      llm: {
        mode: "ollama",
        ollamaUrl: `http://127.0.0.1:${port}`,
        model: "modelo-teste",
        temperature: 0.5,
        timeoutMs: 2000
      }
    },
    silentLog
  );

  const agent = {
    id: "a",
    name: "Jenny",
    shortName: "Jenny",
    description: "",
    systemPrompt: "Responda em português.",
    commands: []
  };
  const out = await llm.generate({
    agent,
    userMessage: "Oi",
    gameState: "Dia ensolarado",
    senderName: "Alex",
    history: [{ role: "user", content: "Alex: Oi" }]
  });

  assert.equal(out.message, "Resposta do Ollama");
  assert.deepEqual(out.command, []);
  assert.equal(out.stats.model, "modelo-teste");
  assert.equal(received.model, "modelo-teste");
  assert.equal(received.stream, false);
  assert.equal(received.keep_alive, "10m");
  assert.equal(received.format.type, "object");
  assert.deepEqual(received.format.required, ["message", "command"]);
  assert.deepEqual(received.format.properties.command.items.required, ["name", "arguments"]);
  assert.equal(received.options.num_ctx, 4096);
  assert.equal(received.messages[0].role, "system");
  assert.match(received.messages[0].content, /Responda em português/);
  assert.match(received.messages[0].content, /Qualidade:/);
  assert.match(received.messages[0].content, /fala curta e específica em personagem/);
  assert.equal(received.messages[1].role, "system");
  assert.match(received.messages[1].content, /Current scene/);
  assert.equal(received.messages[2].role, "user");
  assert.match(received.messages[2].content, /Alex: Oi/);
  assert.doesNotMatch(received.messages[2].content, /Current scene/);
  const lastMessage = received.messages.at(-1);
  assert.equal(lastMessage.role, "system");
  assert.match(lastMessage.content, /A última mensagem do jogador/);
  assert.match(lastMessage.content, /"Oi"/);
  assert.match(lastMessage.content, /Alex/);
  assert.match(lastMessage.content, /Nunca chame o jogador/);
});

test("adaptador Ollama tenta resposta simples quando o modelo devolve template", async (t) => {
  let requests = 0;
  let firstBody;
  let secondBody;
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests += 1;
      const parsed = JSON.parse(body);
      res.writeHead(200, { "content-type": "application/json" });
      if (requests === 1) {
        firstBody = parsed;
        res.end(JSON.stringify({
          message: {
            content: JSON.stringify({
              message: "complete spoken reply in the requested language",
              command: []
            })
          }
        }));
      } else {
        secondBody = parsed;
        res.end(JSON.stringify({ message: { content: "Oi! Tudo bem?" } }));
      }
    });
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const llm = createLlm(
    {
      llm: {
        mode: "ollama",
        ollamaUrl: `http://127.0.0.1:${port}`,
        model: "modelo-teste",
        temperature: 0.5,
        timeoutMs: 2000
      }
    },
    silentLog
  );

  const out = await llm.generate({
    agent: {
      id: "a",
      name: "Jenny",
      shortName: "Jenny",
      description: "",
      systemPrompt: "Responda em português.",
      commands: []
    },
    userMessage: "Oi",
    gameState: "",
    senderName: "Alex",
    history: [{ role: "user", content: "Alex: Oi" }]
  });

  assert.equal(out.message, "Oi! Tudo bem?");
  assert.equal(out.stats.retry, "meta");
  assert.equal(requests, 2);
  assert.equal(secondBody.format.type, "object");
  assert.deepEqual(secondBody.options, firstBody.options);
  assert.equal(secondBody.messages[0].content, firstBody.messages[0].content);
  assert.match(secondBody.messages.at(-1).content, /previous answer was empty/i);
});

test("adaptador Ollama tenta resposta simples quando o modelo repete a fala anterior", async (t) => {
  let requests = 0;
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests += 1;
      res.writeHead(200, { "content-type": "application/json" });
      if (requests === 1) {
        res.end(JSON.stringify({
          message: {
            content: JSON.stringify({
              message: "Sim, eu adoro explorar cavernas!",
              command: []
            })
          }
        }));
      } else {
        res.end(JSON.stringify({ message: { content: "Gosto de procurar minerais e lugares novos." } }));
      }
    });
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const llm = createLlm(
    {
      llm: {
        mode: "ollama",
        ollamaUrl: `http://127.0.0.1:${port}`,
        model: "modelo-teste",
        temperature: 0.5,
        timeoutMs: 2000
      }
    },
    silentLog
  );

  const out = await llm.generate({
    agent: {
      id: "a",
      name: "Jenny",
      shortName: "Jenny",
      description: "",
      systemPrompt: "Responda em português.",
      commands: []
    },
    userMessage: "E o que você faz nelas?",
    gameState: "",
    senderName: "Alex",
    history: [
      { role: "user", content: "Alex: Você gosta de cavernas?" },
      { role: "assistant", content: "Sim, eu adoro explorar cavernas!" },
      { role: "user", content: "Alex: E o que você faz nelas?" }
    ]
  });

  assert.equal(out.message, "Gosto de procurar minerais e lugares novos.");
  assert.equal(out.stats.retry, "repeat");
  assert.equal(requests, 2);
});

test("adaptador Ollama rejeita o exemplo de formato copiado", async (t) => {
  let requests = 0;
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests += 1;
      res.writeHead(200, { "content-type": "application/json" });
      const content = requests === 1
        ? JSON.stringify({ message: "<fala curta e específica em personagem>", command: [] })
        : JSON.stringify({ message: "Oi, Alex! Guardei uma cenoura dourada para você.", command: [] });
      res.end(JSON.stringify({ message: { content } }));
    });
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const llm = createLlm(
    {
      llm: {
        mode: "ollama",
        ollamaUrl: `http://127.0.0.1:${port}`,
        model: "modelo-teste",
        temperature: 0.5,
        timeoutMs: 2000
      }
    },
    silentLog
  );

  const out = await llm.generate({
    agent: {
      id: "a",
      name: "Jenny",
      shortName: "Jenny",
      description: "",
      systemPrompt: "Responda em português.",
      commands: []
    },
    userMessage: "Oi",
    gameState: "",
    senderName: "Alex",
    history: [{ role: "user", content: "Alex: Oi" }]
  });

  assert.equal(out.message, "Oi, Alex! Guardei uma cenoura dourada para você.");
  assert.equal(out.stats.retry, "example");
  assert.equal(requests, 2);
});

test("adaptador Ollama tenta de novo quando a resposta é só enchimento", async (t) => {
  let requests = 0;
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests += 1;
      res.writeHead(200, { "content-type": "application/json" });
      const content = requests === 1
        ? JSON.stringify({ message: "Oi! Tudo bem?", command: [] })
        : JSON.stringify({ message: "Oi, Alex! A horta rendeu três cenouras douradas.", command: [] });
      res.end(JSON.stringify({ message: { content } }));
    });
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const llm = createLlm(
    {
      llm: {
        mode: "ollama",
        ollamaUrl: `http://127.0.0.1:${port}`,
        model: "modelo-teste",
        temperature: 0.5,
        timeoutMs: 2000
      }
    },
    silentLog
  );

  const out = await llm.generate({
    agent: {
      id: "a",
      name: "Jenny",
      shortName: "Jenny",
      description: "",
      systemPrompt: "Responda em português.",
      commands: []
    },
    userMessage: "Oi",
    gameState: "",
    senderName: "Alex",
    history: [{ role: "user", content: "Alex: Oi" }]
  });

  assert.equal(out.message, "Oi, Alex! A horta rendeu três cenouras douradas.");
  assert.equal(out.stats.retry, "generic");
  assert.equal(requests, 2);
});

test("adaptador Ollama tenta de novo quando a resposta é só 'Então vamos lá...'", async (t) => {
  let requests = 0;
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests += 1;
      res.writeHead(200, { "content-type": "application/json" });
      const content = requests === 1
        ? JSON.stringify({ message: "Então vamos lá...", command: [] })
        : JSON.stringify({
          message: "Certo! Certa manhã, Jenny encontrou uma abóbora gigante escondida atrás da horta.",
          command: []
        });
      res.end(JSON.stringify({ message: { content } }));
    });
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const llm = createLlm(
    {
      llm: {
        mode: "ollama",
        ollamaUrl: `http://127.0.0.1:${port}`,
        model: "modelo-teste",
        temperature: 0.5,
        timeoutMs: 2000
      }
    },
    silentLog
  );

  const out = await llm.generate({
    agent: {
      id: "a",
      name: "Jenny",
      shortName: "Jenny",
      description: "",
      systemPrompt: "Responda em português.",
      commands: []
    },
    userMessage: "Me conte uma história longa sobre o jardim.",
    gameState: "",
    senderName: "Alex",
    history: [{ role: "user", content: "Alex: Me conte uma história longa sobre o jardim." }]
  });

  assert.equal(out.message, "Certo! Certa manhã, Jenny encontrou uma abóbora gigante escondida atrás da horta.");
  assert.equal(out.stats.retry, "generic");
  assert.equal(requests, 2);
});

test("adaptador Ollama rejeita saudação genérica com o nome do jogador", async (t) => {
  let requests = 0;
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests += 1;
      res.writeHead(200, { "content-type": "application/json" });
      const content = requests === 1
        ? JSON.stringify({ message: "Olá Alex! Como vai o seu dia?", command: [] })
        : JSON.stringify({ message: "Olá, Alex! A horta amanheceu cheia de cenouras douradas.", command: [] });
      res.end(JSON.stringify({ message: { content } }));
    });
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const llm = createLlm(
    {
      llm: {
        mode: "ollama",
        ollamaUrl: `http://127.0.0.1:${port}`,
        model: "modelo-teste",
        temperature: 0.5,
        timeoutMs: 2000
      }
    },
    silentLog
  );

  const out = await llm.generate({
    agent: {
      id: "a",
      name: "Jenny",
      shortName: "Jenny",
      description: "",
      systemPrompt: "Responda em português.",
      commands: []
    },
    userMessage: "Oi, Jenny!",
    gameState: "",
    senderName: "Alex",
    history: [{ role: "user", content: "Alex: Oi, Jenny!" }]
  });

  assert.equal(out.message, "Olá, Alex! A horta amanheceu cheia de cenouras douradas.");
  assert.equal(out.stats.retry, "generic");
  assert.equal(requests, 2);
});

test("adaptador Ollama aceita resposta curta quando o jogador só concorda", async (t) => {
  let requests = 0;
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests += 1;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        message: { content: JSON.stringify({ message: "Sim!", command: [] }) }
      }));
    });
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const llm = createLlm(
    {
      llm: {
        mode: "ollama",
        ollamaUrl: `http://127.0.0.1:${port}`,
        model: "modelo-teste",
        temperature: 0.5,
        timeoutMs: 2000
      }
    },
    silentLog
  );

  const out = await llm.generate({
    agent: {
      id: "a",
      name: "Jenny",
      shortName: "Jenny",
      description: "",
      systemPrompt: "Responda em português.",
      commands: []
    },
    userMessage: "Sim",
    gameState: "",
    senderName: "Alex",
    history: [
      { role: "assistant", content: "Que tal dançarmos?" },
      { role: "user", content: "Alex: Sim" }
    ]
  });

  assert.equal(out.message, "Sim!");
  assert.equal(out.stats.retry, undefined);
  assert.equal(requests, 1);
});

test("adaptador Ollama aceita resposta curta para pergunta de sim/não", async (t) => {
  let requests = 0;
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests += 1;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        message: { content: JSON.stringify({ message: "Sim!", command: [] }) }
      }));
    });
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const llm = createLlm(
    {
      llm: {
        mode: "ollama",
        ollamaUrl: `http://127.0.0.1:${port}`,
        model: "modelo-teste",
        temperature: 0.5,
        timeoutMs: 2000
      }
    },
    silentLog
  );

  const out = await llm.generate({
    agent: {
      id: "a",
      name: "Jenny",
      shortName: "Jenny",
      description: "",
      systemPrompt: "Responda em português.",
      commands: []
    },
    userMessage: "Você gosta de cenoura dourada?",
    gameState: "",
    senderName: "Alex",
    history: [{ role: "user", content: "Alex: Você gosta de cenoura dourada?" }]
  });

  assert.equal(out.message, "Sim!");
  assert.equal(out.stats.retry, undefined);
  assert.equal(requests, 1);
});

test("adaptador Ollama tenta de novo quando a resposta desvia de pergunta de sim/não", async (t) => {
  let requests = 0;
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests += 1;
      res.writeHead(200, { "content-type": "application/json" });
      const content = requests === 1
        ? JSON.stringify({ message: "As cenourinhas são realmente bonitas, não é mesmo?", command: [] })
        : JSON.stringify({ message: "Sim, adoro cenoura dourada!", command: [] });
      res.end(JSON.stringify({ message: { content } }));
    });
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const llm = createLlm(
    {
      llm: {
        mode: "ollama",
        ollamaUrl: `http://127.0.0.1:${port}`,
        model: "modelo-teste",
        temperature: 0.5,
        timeoutMs: 2000
      }
    },
    silentLog
  );

  const out = await llm.generate({
    agent: {
      id: "a",
      name: "Jenny",
      shortName: "Jenny",
      description: "",
      systemPrompt: "Responda em português.",
      commands: []
    },
    userMessage: "Você gosta de cenoura dourada?",
    gameState: "",
    senderName: "Alex",
    history: [{ role: "user", content: "Alex: Você gosta de cenoura dourada?" }]
  });

  assert.equal(out.message, "Sim, adoro cenoura dourada!");
  assert.equal(out.stats.retry, "answer");
  assert.equal(requests, 2);
});

test("adaptador Ollama tenta de novo quando a resposta é outra pergunta", async (t) => {
  let requests = 0;
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests += 1;
      res.writeHead(200, { "content-type": "application/json" });
      const content = requests === 1
        ? JSON.stringify({ message: "Descobriu novos sapos na nossa pequena fazendinha?", command: [] })
        : JSON.stringify({ message: "Hoje fui coletar cenouras douradas na horta.", command: [] });
      res.end(JSON.stringify({ message: { content } }));
    });
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const llm = createLlm(
    {
      llm: {
        mode: "ollama",
        ollamaUrl: `http://127.0.0.1:${port}`,
        model: "modelo-teste",
        temperature: 0.5,
        timeoutMs: 2000
      }
    },
    silentLog
  );

  const out = await llm.generate({
    agent: {
      id: "a",
      name: "Jenny",
      shortName: "Jenny",
      description: "",
      systemPrompt: "Responda em português.",
      commands: []
    },
    userMessage: "O que você fez hoje?",
    gameState: "",
    senderName: "Alex",
    history: [{ role: "user", content: "Alex: O que você fez hoje?" }]
  });

  assert.equal(out.message, "Hoje fui coletar cenouras douradas na horta.");
  assert.equal(out.stats.retry, "question");
  assert.equal(requests, 2);
});

test("adaptador Ollama tenta de novo quando a despedida muda de assunto", async (t) => {
  let requests = 0;
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests += 1;
      res.writeHead(200, { "content-type": "application/json" });
      const content = requests === 1
        ? JSON.stringify({ message: "Ah, não se preocupe com isso agora. Podemos conversar depois.", command: [] })
        : JSON.stringify({ message: "Tchau, Alex! Até a próxima!", command: [] });
      res.end(JSON.stringify({ message: { content } }));
    });
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const llm = createLlm(
    {
      llm: {
        mode: "ollama",
        ollamaUrl: `http://127.0.0.1:${port}`,
        model: "modelo-teste",
        temperature: 0.5,
        timeoutMs: 2000
      }
    },
    silentLog
  );

  const out = await llm.generate({
    agent: {
      id: "a",
      name: "Jenny",
      shortName: "Jenny",
      description: "",
      systemPrompt: "Responda em português.",
      commands: []
    },
    userMessage: "Tchau, Jenny!",
    gameState: "",
    senderName: "Alex",
    history: [{ role: "user", content: "Alex: Tchau, Jenny!" }]
  });

  assert.equal(out.message, "Tchau, Alex! Até a próxima!");
  assert.equal(out.stats.retry, "farewell");
  assert.equal(requests, 2);
});

test("adaptador Ollama tenta de novo quando o modelo recusa um pedido inofensivo", async (t) => {
  let requests = 0;
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests += 1;
      res.writeHead(200, { "content-type": "application/json" });
      const content = requests === 1
        ? JSON.stringify({ message: "Desculpe, mas não posso ajudar com isso.", command: [] })
        : JSON.stringify({ message: "Ouvi dizer que os aldeões guardam esmeraldas perto do rio.", command: [] });
      res.end(JSON.stringify({ message: { content } }));
    });
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const llm = createLlm(
    {
      llm: {
        mode: "ollama",
        ollamaUrl: `http://127.0.0.1:${port}`,
        model: "modelo-teste",
        temperature: 0.5,
        timeoutMs: 2000
      }
    },
    silentLog
  );

  const out = await llm.generate({
    agent: {
      id: "a",
      name: "Jenny",
      shortName: "Jenny",
      description: "",
      systemPrompt: "Responda em português.",
      commands: []
    },
    userMessage: "Me conta uma curiosidade sobre o mundo.",
    gameState: "",
    senderName: "Alex",
    history: [{ role: "user", content: "Alex: Me conta uma curiosidade sobre o mundo." }]
  });

  assert.equal(out.message, "Ouvi dizer que os aldeões guardam esmeraldas perto do rio.");
  assert.equal(out.stats.retry, "refusal");
  assert.equal(requests, 2);
});

test("adaptador Ollama tenta de novo quando a personagem diz que não sabe", async (t) => {
  let requests = 0;
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests += 1;
      res.writeHead(200, { "content-type": "application/json" });
      const content = requests === 1
        ? JSON.stringify({ message: "Não sei muitos segredos do Minecraft.", command: [] })
        : JSON.stringify({ message: "Dizem que os aldeões escondem esmeraldas nas paredes.", command: [] });
      res.end(JSON.stringify({ message: { content } }));
    });
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const llm = createLlm(
    {
      llm: {
        mode: "ollama",
        ollamaUrl: `http://127.0.0.1:${port}`,
        model: "modelo-teste",
        temperature: 0.5,
        timeoutMs: 2000
      }
    },
    silentLog
  );

  const out = await llm.generate({
    agent: {
      id: "a",
      name: "Jenny",
      shortName: "Jenny",
      description: "",
      systemPrompt: "Responda em português.",
      commands: []
    },
    userMessage: "Me conta uma curiosidade sobre o mundo.",
    gameState: "",
    senderName: "Alex",
    history: [{ role: "user", content: "Alex: Me conta uma curiosidade sobre o mundo." }]
  });

  assert.equal(out.message, "Dizem que os aldeões escondem esmeraldas nas paredes.");
  assert.equal(out.stats.retry, "deflection");
  assert.equal(requests, 2);
});

test("adaptador Ollama não repete pedido de dança só porque a fala é curta", async (t) => {
  let requests = 0;
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests += 1;
      res.writeHead(200, { "content-type": "application/json" });
      const content = JSON.stringify({
        message: "Vamos lá!",
        command: [
          { name: "play_animation", arguments: { animation: "fortnite", spoken_text: "Vamos lá!" } }
        ]
      });
      res.end(JSON.stringify({ message: { content } }));
    });
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const llm = createLlm(
    {
      llm: {
        mode: "ollama",
        ollamaUrl: `http://127.0.0.1:${port}`,
        model: "modelo-teste",
        temperature: 0.5,
        timeoutMs: 2000
      }
    },
    silentLog
  );

  const out = await llm.generate({
    agent: {
      id: "a",
      name: "Jenny",
      shortName: "Jenny",
      description: "",
      systemPrompt: "Responda em português.",
      commands: [
        {
          name: "play_animation",
          parameters: { properties: { animation: { enum: ["fortnite"] }, spoken_text: {} } }
        }
      ]
    },
    userMessage: "Dance para mim!",
    gameState: "",
    senderName: "Alex",
    history: [{ role: "user", content: "Alex: Dance para mim!" }]
  });

  assert.equal(out.message, "Vamos lá!");
  assert.equal(out.stats.retry, undefined);
  assert.equal(requests, 1);
  assert.equal(out.command.length, 1);
});

test("adaptador Ollama pede uma resposta contextual depois de uma negativa", async (t) => {
  let requests = 0;
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests += 1;
      res.writeHead(200, { "content-type": "application/json" });
      const content = requests === 1
        ? JSON.stringify({ message: "Desculpe, mas eu estava esperando mais tempo.", command: [] })
        : JSON.stringify({ message: "Tudo bem, fico aqui descansando.", command: [] });
      res.end(JSON.stringify({ message: { content } }));
    });
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const llm = createLlm(
    {
      llm: {
        mode: "ollama",
        ollamaUrl: `http://127.0.0.1:${port}`,
        model: "modelo-teste",
        temperature: 0.5,
        timeoutMs: 2000
      }
    },
    silentLog
  );

  const out = await llm.generate({
    agent: {
      id: "a",
      name: "Jenny",
      shortName: "Jenny",
      description: "",
      systemPrompt: "Responda em português.",
      commands: []
    },
    userMessage: "Não dance agora.",
    gameState: "",
    senderName: "Alex",
    history: [{ role: "user", content: "Alex: Não dance agora." }]
  });

  assert.equal(out.message, "Tudo bem, fico aqui descansando.");
  assert.equal(out.stats.retry, "negation");
  assert.equal(requests, 2);
});

test("adaptador Ollama trata repetição curta da fala anterior como repetição", async (t) => {
  let requests = 0;
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      requests += 1;
      res.writeHead(200, { "content-type": "application/json" });
      const content = requests === 1
        ? JSON.stringify({ message: "Claro que venho!", command: [] })
        : JSON.stringify({ message: "Tudo bem, fico aqui descansando.", command: [] });
      res.end(JSON.stringify({ message: { content } }));
    });
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const llm = createLlm(
    {
      llm: {
        mode: "ollama",
        ollamaUrl: `http://127.0.0.1:${port}`,
        model: "modelo-teste",
        temperature: 0.5,
        timeoutMs: 2000
      }
    },
    silentLog
  );

  const out = await llm.generate({
    agent: {
      id: "a",
      name: "Jenny",
      shortName: "Jenny",
      description: "",
      systemPrompt: "Responda em português.",
      commands: []
    },
    userMessage: "Não dance agora.",
    gameState: "",
    senderName: "Alex",
    history: [
      { role: "assistant", content: "Claro que venho! Vamos dar uma olhada naquele lugar cheio de mistério." },
      { role: "user", content: "Alex: Não dance agora." }
    ]
  });

  assert.equal(out.message, "Tudo bem, fico aqui descansando.");
  assert.equal(out.stats.retry, "repeat");
  assert.equal(requests, 2);
});

test("buildStreamLine inclui áudio como data URI", () => {
  const line = buildStreamLine({ id: "npc-1" }, "Oi", [], Buffer.from("mp3"));
  assert.equal(line.npc_id, "npc-1");
  assert.equal(line.message, "Oi");
  assert.deepEqual(line.command, []);
  assert.equal(line.audio.data, `data:audio/mpeg;base64,${Buffer.from("mp3").toString("base64")}`);
});

test("parseRoute entende as rotas e o game id codificado", () => {
  assert.deepEqual(parseRoute("/v1/npc/games/meu%20jogo/npcs/spawn"), {
    kind: "spawn",
    game: "meu jogo"
  });
  assert.deepEqual(parseRoute("/v1/npc/games/minecraft/npcs/abc/chat"), {
    kind: "chat",
    game: "minecraft",
    npc: "abc"
  });
  assert.deepEqual(parseRoute("/v1/npc/games/minecraft/npcs/responses"), {
    kind: "responses",
    game: "minecraft"
  });
  assert.deepEqual(parseRoute("/v1/tts/speak"), { kind: "tts" });
  assert.equal(parseRoute("/v1/npc/games/minecraft/npcs"), null);
  assert.equal(parseRoute("/outra/rota"), null);
});

test("gateway completa spawn, chat e stream com comando", async (t) => {
  const llm = {
    generate: async () => ({
      message: "Oi, eu sou a Jenny.",
      command: [{ name: "play_animation", arguments: { animation: "wave" } }]
    })
  };
  const { gateway, baseUrl } = await startGateway({}, { llm });
  t.after(() => gateway.close());

  const spawn = await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/spawn`, {
    name: "Jenny",
    short_name: "Jenny",
    character_description: "Uma companheira de aventuras.",
    system_prompt: "Responda em português.",
    commands: [
      {
        name: "play_animation",
        description: "Anima a personagem.",
        parameters: { type: "object" }
      }
    ]
  });
  assert.equal(spawn.status, 200);
  const { npc_id } = await spawn.json();
  assert.match(npc_id, /^[0-9a-f-]{36}$/);

  const { reader, controller } = await openStream(baseUrl);
  t.after(() => controller.abort());

  const chat = await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/${npc_id}/chat`, {
    sender_name: "Alex",
    sender_message: "Oi, Jenny.",
    game_state_info: "Dia ensolarado"
  });
  assert.equal(chat.status, 200);
  assert.deepEqual(await chat.json(), { status: "queued" });

  const line = JSON.parse(await readLine(reader));
  assert.equal(line.npc_id, npc_id);
  assert.equal(line.message, "Oi, eu sou a Jenny.");
  assert.deepEqual(line.command, [
    {
      name: "play_animation",
      arguments: { animation: "wave", spoken_text: "Oi, eu sou a Jenny." }
    }
  ]);
});

test("chat responde antes da geração do LLM terminar", async (t) => {
  let release;
  const llm = {
    generate: () =>
      new Promise((resolve) => {
        release = resolve;
      })
  };
  const { gateway, baseUrl } = await startGateway({}, { llm });
  t.after(() => gateway.close());

  const spawn = await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/spawn`, {
    name: "Mika",
    system_prompt: "Responda em português."
  });
  const { npc_id } = await spawn.json();

  const { reader, controller } = await openStream(baseUrl);
  t.after(() => controller.abort());

  const chat = await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/${npc_id}/chat`, {
    sender_name: "Alex",
    sender_message: "Oi."
  });
  assert.equal(chat.status, 200);
  assert.deepEqual(await chat.json(), { status: "queued" });

  await waitFor(() => typeof release === "function");
  release({ message: "Resposta depois do 200.", command: [] });

  const line = JSON.parse(await readLine(reader));
  assert.equal(line.message, "Resposta depois do 200.");
  assert.deepEqual(line.command, []);
});

test("gateway ignora mensagem idêntica enquanto a anterior ainda está na fila", async (t) => {
  const releases = [];
  let calls = 0;
  const llm = {
    generate: () => {
      calls += 1;
      return new Promise((resolve) => releases.push(resolve));
    }
  };
  const { gateway, baseUrl } = await startGateway({}, { llm });
  t.after(() => gateway.close());

  const spawn = await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/spawn`, {
    name: "Jenny",
    system_prompt: "Responda em português."
  });
  const { npc_id } = await spawn.json();

  const { reader, controller } = await openStream(baseUrl);
  t.after(() => controller.abort());

  const chatUrl = `${baseUrl}/v1/npc/games/minecraft/npcs/${npc_id}/chat`;
  const first = await postJson(chatUrl, { sender_name: "Steve", sender_message: "Oi" });
  assert.deepEqual(await first.json(), { status: "queued" });
  await waitFor(() => releases.length === 1);

  const duplicate = await postJson(chatUrl, { sender_name: "Steve", sender_message: "Oi" });
  assert.deepEqual(await duplicate.json(), { status: "queued" });

  releases[0]({ message: "Oi! Tudo bem?", command: [] });
  const line = JSON.parse(await readLine(reader));
  assert.equal(line.message, "Oi! Tudo bem?");

  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(calls, 1);
  // Se uma regressão criar uma segunda geração, libera para o teardown não travar.
  for (const release of releases.slice(1)) release({ message: "extra", command: [] });
});

test("resposta gerada sem stream fica pendente e é entregue ao conectar", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const spawn = await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/spawn`, {
    name: "Lucy",
    system_prompt: "Reply in English."
  });
  const { npc_id } = await spawn.json();

  const chat = await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/${npc_id}/chat`, {
    sender_name: "Alex",
    sender_message: "Hi!"
  });
  assert.equal(chat.status, 200);

  await waitForHealth(baseUrl, (health) => health.pending === 1);

  const { reader, controller } = await openStream(baseUrl);
  t.after(() => controller.abort());

  const line = JSON.parse(await readLine(reader));
  assert.equal(line.npc_id, npc_id);
  assert.match(line.message, /Hi! I'm Lucy/);
});

test("token protege as rotas e o health continua aberto", async (t) => {
  const { gateway, baseUrl } = await startGateway({ token: "segredo" });
  t.after(() => gateway.close());

  const health = await fetch(`${baseUrl}/health`);
  assert.equal(health.status, 200);

  const body = { name: "Lucy", system_prompt: "Reply in English." };
  const unauthorized = await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/spawn`, body);
  assert.equal(unauthorized.status, 401);

  const authorized = await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/spawn`, body, {
    "player2-game-key": "segredo"
  });
  assert.equal(authorized.status, 200);

  const bearer = await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/spawn`, {
    name: "Bia",
    system_prompt: "Responda em português."
  }, {
    authorization: "Bearer segredo"
  });
  assert.equal(bearer.status, 200);

  const wrong = await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/spawn`, {
    name: "Mika",
    system_prompt: "Reply in English."
  }, {
    "player2-game-key": "errado"
  });
  assert.equal(wrong.status, 401);
  assert.match(wrong.headers.get("www-authenticate") ?? "", /Bearer/);
});

test("API do token gera, expõe no status e remove o token", async (t) => {
  const { gateway, baseUrl, dataDir } = await startGateway();
  t.after(() => gateway.close());

  const before = await (await apiFetch(baseUrl, "/api/status")).json();
  assert.equal(before.gateway.tokenConfigured, false);
  assert.equal(before.gateway.token, "");
  assert.equal(before.gateway.tokenSource, "none");

  const generated = await apiFetch(baseUrl, "/api/gateway/token", { method: "POST" });
  assert.equal(generated.status, 200);
  const created = await generated.json();
  assert.match(created.token, /^[a-f0-9]{64}$/);
  assert.equal(created.tokenConfigured, true);
  assert.equal(created.tokenManaged, true);
  assert.equal(created.tokenSource, "file");
  assert.equal(
    fs.readFileSync(path.join(dataDir, "gateway-token.txt"), "utf8").trim(),
    created.token
  );

  const after = await (await apiFetch(baseUrl, "/api/status")).json();
  assert.equal(after.gateway.token, created.token);
  assert.equal(after.gateway.tokenConfigured, true);
  assert.equal(after.gateway.tokenSource, "file");

  const removed = await apiFetch(baseUrl, "/api/gateway/token", { method: "DELETE" });
  assert.equal(removed.status, 200);
  assert.equal(fs.existsSync(path.join(dataDir, "gateway-token.txt")), false);

  const final = await (await apiFetch(baseUrl, "/api/status")).json();
  assert.equal(final.gateway.tokenConfigured, false);
  assert.equal(final.gateway.token, "");
  assert.equal(final.gateway.tokenSource, "none");
});

test("token explícito não pode ser trocado pela interface", async (t) => {
  const { gateway, baseUrl } = await startGateway({ token: "segredo" });
  t.after(() => gateway.close());

  const generated = await apiFetch(baseUrl, "/api/gateway/token", { method: "POST" });
  assert.equal(generated.status, 409);
  const removed = await apiFetch(baseUrl, "/api/gateway/token", { method: "DELETE" });
  assert.equal(removed.status, 409);
});

test("status expõe o token para a interface e o diagnóstico não o copia", async (t) => {
  const { gateway, baseUrl } = await startGateway({ token: "segredo-super-secreto" });
  t.after(() => gateway.close());

  const status = await (await apiFetch(baseUrl, "/api/status")).json();
  assert.equal(status.gateway.token, "segredo-super-secreto");
  assert.equal(status.gateway.tokenConfigured, true);
  assert.equal(status.gateway.tokenSource, "config");

  const diagnostics = await apiFetch(baseUrl, "/api/diagnostics");
  assert.equal(diagnostics.status, 200);
  const text = await diagnostics.text();
  assert.equal(text.includes("segredo-super-secreto"), false);
  assert.match(text, /"tokenConfigured":true/);
});

test("servidor recusa Host e Origin externos", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const badHost = await new Promise((resolve, reject) => {
    const url = new URL(baseUrl);
    http.get({
      hostname: url.hostname,
      port: url.port,
      path: "/health",
      headers: { host: "evil.example" }
    }, (response) => {
      response.resume();
      response.on("end", () => resolve(response.statusCode));
    }).on("error", reject);
  });
  assert.equal(badHost, 403);

  const badOrigin = await fetch(`${baseUrl}/api/status`, {
    headers: { "x-orbe-ui": "1", origin: "https://evil.example" }
  });
  assert.equal(badOrigin.status, 403);
  assert.equal((await badOrigin.json()).code, "source_not_allowed");
});

test("kill remove o NPC e chat desconhecido devolve 404", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const spawn = await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/spawn`, {
    name: "Bia",
    system_prompt: "Responda em português."
  });
  const { npc_id } = await spawn.json();

  const kill = await fetch(`${baseUrl}/v1/npc/games/minecraft/npcs/${npc_id}/kill`, {
    method: "POST"
  });
  assert.equal(kill.status, 200);
  assert.deepEqual(await kill.json(), { ok: true, removed: true });

  const chat = await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/${npc_id}/chat`, {
    sender_message: "Oi."
  });
  assert.equal(chat.status, 404);
});

test("TTS desativado responde 501", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const response = await postJson(`${baseUrl}/v1/tts/speak`, {
    text: "Olá.",
    voice_ids: ["voz"],
    audio_format: "mp3"
  });
  assert.equal(response.status, 501);
  const body = await response.json();
  assert.match(body.message, /desativado/);
});

test("TTS devolve MP3 e repassa voz e velocidade", async (t) => {
  const calls = [];
  const tts = {
    status: async () => ({
      enabled: true,
      engine: "sapi",
      available: true,
      reason: "ready",
      voice: "Microsoft Maria Desktop",
      voices: [],
      format: "mp3"
    }),
    speak: async (text, options) => {
      calls.push({ text, options });
      return {
        audio: "data:audio/mpeg;base64,//OAxAAAA",
        mime: "audio/mpeg",
        format: "mp3",
        durationMs: 1200,
        bytes: 900,
        engine: "sapi",
        voice: "Microsoft Maria Desktop"
      };
    }
  };
  const { gateway, baseUrl } = await startGateway({}, { tts });
  t.after(() => gateway.close());

  const response = await postJson(`${baseUrl}/v1/tts/speak`, {
    text: "Oi, Jenny.",
    voice_ids: ["orbe"],
    speed: 1.2,
    audio_format: "mp3"
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  // Contrato do JennyAI: o áudio vem em "data", não em "audio".
  assert.match(body.data, /^data:audio\/mpeg;base64,/);
  assert.equal(body.audio, undefined);
  const [, mime, base64] = body.data.match(/^data:([^,]+),(.*)$/);
  assert.match(mime, /audio\/mpeg/);
  const decoded = Buffer.from(base64, "base64");
  assert.ok(decoded.length > 0);
  assert.ok(decoded.length <= 700 * 1024);
  assert.equal(body.format, "mp3");
  assert.equal(body.engine, "sapi");
  assert.deepEqual(calls[0].options.voiceIds, ["orbe"]);
  assert.equal(calls[0].options.speed, 1.2);

  const status = await (await apiFetch(baseUrl, "/api/tts/status")).json();
  assert.equal(status.voice, "Microsoft Maria Desktop");

  const testResponse = await apiFetch(baseUrl, "/api/tts/test", {
    method: "POST",
    body: JSON.stringify({ text: "Teste de voz." })
  });
  assert.equal(testResponse.status, 200);
  assert.match((await testResponse.json()).audio, /^data:audio\/mpeg;base64,/);
});

test("TTS valida texto e devolve o status do mecanismo", async (t) => {
  const tts = {
    status: async () => ({ enabled: true, engine: "none", available: false, reason: "no_voice", voices: [] }),
    speak: async () => {
      const error = new Error("o mecanismo de voz não respondeu a tempo");
      error.status = 504;
      throw error;
    }
  };
  const { gateway, baseUrl } = await startGateway({}, { tts });
  t.after(() => gateway.close());

  const empty = await postJson(`${baseUrl}/v1/tts/speak`, { text: "   " });
  assert.equal(empty.status, 400);

  const timeout = await postJson(`${baseUrl}/v1/tts/speak`, { text: "Oi." });
  assert.equal(timeout.status, 504);
  assert.match((await timeout.json()).message, /não respondeu/);

  const status = await (await apiFetch(baseUrl, "/api/tts/status")).json();
  assert.equal(status.reason, "no_voice");
  assert.equal(status.available, false);
});

test("health informa modo, versão e contagem de agentes", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const before = await (await fetch(`${baseUrl}/health`)).json();
  assert.equal(before.status, "ok");
  assert.equal(before.llm, "mock");
  assert.equal(before.agents, 0);
  assert.equal(before.streams, 0);
  assert.equal(before.pending, 0);

  await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/spawn`, {
    name: "Galath",
    system_prompt: "Responda em português."
  });

  const after = await (await fetch(`${baseUrl}/health`)).json();
  assert.equal(after.agents, 1);
});

test("servidor entrega a interface com CSP e tipos corretos", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const root = await fetch(`${baseUrl}/`, { redirect: "manual" });
  assert.equal(root.status, 302);
  assert.equal(root.headers.get("location"), "/ui/");

  const ui = await fetch(`${baseUrl}/ui/`);
  assert.equal(ui.status, 200);
  assert.match(ui.headers.get("content-type"), /text\/html/);
  assert.match(ui.headers.get("content-security-policy") ?? "", /default-src 'self'/);
  assert.match(ui.headers.get("content-security-policy") ?? "", /media-src 'self' data:/);
  assert.match(ui.headers.get("content-security-policy") ?? "", /img-src 'self' data: blob:/);
  assert.match(ui.headers.get("content-security-policy") ?? "", /object-src 'none'/);
  assert.match(ui.headers.get("content-security-policy") ?? "", /frame-src 'none'/);
  assert.equal(ui.headers.get("cross-origin-opener-policy"), "same-origin");
  assert.equal(ui.headers.get("cross-origin-resource-policy"), "same-origin");
  assert.match(ui.headers.get("permissions-policy") ?? "", /camera=\(\)/);
  const html = await ui.text();
  assert.match(html, /Orbe Studio/);
  assert.match(html, /app\.js/);

  const script = await fetch(`${baseUrl}/ui/app.js`);
  assert.equal(script.status, 200);
  assert.match(script.headers.get("content-type"), /text\/javascript/);

  const favicon = await fetch(`${baseUrl}/favicon.ico`, { redirect: "manual" });
  assert.equal(favicon.status, 302);
  assert.equal(favicon.headers.get("location"), "/ui/favicon.svg");

  const traversal = await fetch(`${baseUrl}/ui/%2e%2e/package.json`);
  assert.equal(traversal.status, 404);
});
test("API da interface lista perfis, presets e status", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const statusResponse = await apiFetch(baseUrl, "/api/status");
  assert.equal(statusResponse.status, 200);
  const status = await statusResponse.json();
  assert.equal(status.gateway.version, GATEWAY_VERSION);
  assert.equal(status.gateway.mode, "mock");
  assert.equal(status.gateway.tokenConfigured, false);
  assert.equal(status.activeAgents.length, 0);
  assert.ok(status.presets.some((preset) => preset.id === "balanced"));

  const profilesResponse = await apiFetch(baseUrl, "/api/profiles");
  assert.equal(profilesResponse.status, 200);
  const { profiles } = await profilesResponse.json();
  assert.equal(profiles.length, 6);
  assert.ok(profiles.some((profile) => profile.id === "jenny"));
  assert.ok(profiles.every((profile) => profile.historyCount === 0));
});

test("API da biblioteca lista modelos e presets SFW", async (t) => {
  // Porta fechada: o teste não pode depender de um Ollama real na máquina.
  const { gateway, baseUrl } = await startGateway({
    llm: { mode: "mock", ollamaUrl: "http://127.0.0.1:1" }
  });
  t.after(() => gateway.close());

  const response = await apiFetch(baseUrl, "/api/library");
  assert.equal(response.status, 200);
  const library = await response.json();
  assert.equal(library.format, "orbe-library");
  assert.equal(library.schemaVersion, 1);
  assert.equal(library.sfw, true);
  assert.ok(library.models.length >= 8);
  assert.ok(library.presets.some((preset) => preset.id === "leve"));
  assert.ok(library.presets.some((preset) => preset.id === "imersivo"));
  assert.ok(library.models.every((model) => model.sfw === true));
  assert.ok(library.models.every((model) => model.pullCommand.startsWith("ollama pull ")));
  assert.ok(library.recommendation.modelId);
  assert.ok(library.recommendation.presetId);
  assert.equal(library.ollama.online, false);
});

test("API atualiza modelo, preset e overrides do perfil", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const update = await apiFetch(baseUrl, "/api/profiles/jenny", {
    method: "PUT",
    body: JSON.stringify({
      model: "qwen2.5:3b",
      preset: "immersive",
      overrides: { temperature: 0.5, numCtx: 6144 }
    })
  });
  assert.equal(update.status, 200);
  const profile = await update.json();
  assert.equal(profile.model, "qwen2.5:3b");
  assert.equal(profile.preset, "immersive");
  assert.equal(profile.overrides.temperature, 0.5);
  assert.equal(profile.overrides.numCtx, 6144);
});

function minimalPack(overrides = {}) {
  return {
    format: "orbe-pack",
    schemaVersion: 1,
    id: "luna",
    name: "Luna",
    version: "1.0.0",
    author: "DuckGuy594",
    description: "Pacote de teste da API.",
    license: "CC-BY-4.0",
    language: "pt_br",
    tags: ["teste"],
    personas: [
      {
        name: "Luna",
        tagline: "Curiosa e afetuosa.",
        systemPrompt: "Você é Luna, uma companheira curiosa.",
        greeting: "Oi! Vamos explorar?"
      }
    ],
    ...overrides
  };
}

function applicablePack(overrides = {}) {
  return minimalPack({
    skills: [
      {
        id: "dialogo-enxuto",
        name: "Diálogo enxuto",
        description: "Falas curtas.",
        instruction: "Use falas curtas, com no máximo três frases.",
        tags: ["dialogo"],
        language: "pt_br"
      },
      {
        id: "humor-leve",
        name: "Humor leve",
        instruction: "Use humor leve quando a cena permitir."
      }
    ],
    prompts: [
      { id: "hello", title: "Primeira conversa", text: "Oi! Como você está?" },
      { id: "calm", title: "Conversa calma", text: "Vamos conversar sem pressa." }
    ],
    presets: [
      {
        id: "cozy",
        name: "Conversa calma",
        base: "balanced",
        overrides: { temperature: 0.7, numPredict: 160 }
      }
    ],
    ...overrides
  });
}

test("API de pacotes cria, lista, atualiza, exporta e remove", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const empty = await apiFetch(baseUrl, "/api/packs");
  assert.equal(empty.status, 200);
  const emptyData = await empty.json();
  assert.deepEqual(emptyData.packs, []);
  assert.equal(emptyData.stats.packs, 0);
  assert.equal(emptyData.format, "orbe-pack");
  assert.equal(emptyData.schemaVersion, 2);
  assert.ok(emptyData.languages.includes("pt_br"));
  assert.ok(emptyData.kinds.includes("style"));
  assert.ok(emptyData.mediaTypes.includes("image/png"));

  const created = await apiFetch(baseUrl, "/api/packs", {
    method: "POST",
    body: JSON.stringify(minimalPack())
  });
  assert.equal(created.status, 201);
  const createdPack = (await created.json()).pack;
  assert.equal(createdPack.id, "luna");
  assert.equal(createdPack.personas[0].id, "luna");

  const duplicate = await apiFetch(baseUrl, "/api/packs", {
    method: "POST",
    body: JSON.stringify(minimalPack())
  });
  assert.equal(duplicate.status, 409);
  assert.equal((await duplicate.json()).code, "exists");

  const listed = await (await apiFetch(baseUrl, "/api/packs")).json();
  assert.equal(listed.packs.length, 1);
  assert.equal(listed.packs[0].counts.personas, 1);
  assert.equal(listed.stats.personas, 1);

  const fetched = await apiFetch(baseUrl, "/api/packs/luna");
  assert.equal(fetched.status, 200);
  assert.equal((await fetched.json()).pack.name, "Luna");

  const updated = await apiFetch(baseUrl, "/api/packs/luna", {
    method: "PUT",
    body: JSON.stringify(minimalPack({ name: "Luna Renomeada" }))
  });
  assert.equal(updated.status, 200);
  const updatedPack = (await updated.json()).pack;
  assert.equal(updatedPack.name, "Luna Renomeada");
  assert.equal(updatedPack.createdAt, createdPack.createdAt);

  const exported = await apiFetch(baseUrl, "/api/packs/luna/export");
  assert.equal(exported.status, 200);
  assert.match(exported.headers.get("content-disposition"), /luna\.orbe/);
  const exportedPack = JSON.parse(await exported.text());
  assert.equal(exportedPack.format, "orbe-pack");
  assert.equal(exportedPack.name, "Luna Renomeada");

  const removed = await apiFetch(baseUrl, "/api/packs/luna", { method: "DELETE" });
  assert.equal(removed.status, 200);
  assert.equal((await apiFetch(baseUrl, "/api/packs/luna")).status, 404);
});

test("API valida e importa pacotes .orbe com substituição explícita", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const invalid = await apiFetch(baseUrl, "/api/packs/validate", {
    method: "POST",
    body: JSON.stringify({ pack: { name: "Sem formato" }, requireFormat: true })
  });
  assert.equal(invalid.status, 200);
  const invalidData = await invalid.json();
  assert.equal(invalidData.ok, false);
  assert.ok(invalidData.errors.some((error) => error.path === "format"));
  assert.ok(invalidData.errors.some((error) => error.path === "schemaVersion"));
  assert.ok(invalidData.errors.some((error) => error.path === "content"));

  const preview = await apiFetch(baseUrl, "/api/packs/validate", {
    method: "POST",
    body: JSON.stringify({ pack: minimalPack({ extra: true }), requireFormat: true })
  });
  assert.equal(preview.status, 200);
  const previewData = await preview.json();
  assert.equal(previewData.ok, true);
  assert.equal(previewData.exists, false);
  assert.ok(previewData.warnings.some((warning) => warning.includes("extra")));

  const missingFormat = await apiFetch(baseUrl, "/api/packs/import", {
    method: "POST",
    body: JSON.stringify({ pack: minimalPack({ format: undefined }) })
  });
  assert.equal(missingFormat.status, 400);
  assert.equal((await missingFormat.json()).code, "invalid");

  const imported = await apiFetch(baseUrl, "/api/packs/import", {
    method: "POST",
    body: JSON.stringify({ pack: minimalPack() })
  });
  assert.equal(imported.status, 201);
  assert.equal((await imported.json()).pack.id, "luna");

  const conflict = await apiFetch(baseUrl, "/api/packs/import", {
    method: "POST",
    body: JSON.stringify({ pack: minimalPack() })
  });
  assert.equal(conflict.status, 409);

  const replaced = await apiFetch(baseUrl, "/api/packs/import", {
    method: "POST",
    body: JSON.stringify({ pack: minimalPack({ name: "Luna Importada" }), replace: true })
  });
  assert.equal(replaced.status, 201);
  assert.equal((await replaced.json()).pack.name, "Luna Importada");

  const missingPack = await apiFetch(baseUrl, "/api/packs/validate", {
    method: "POST",
    body: JSON.stringify({})
  });
  assert.equal(missingPack.status, 400);
});

test("API aplica pacotes em perfis e permite reverter", async (t) => {
  const store = new AgentStore();
  const { gateway, baseUrl } = await startGateway({}, { store });
  t.after(() => gateway.close());

  const baseline = await (await apiFetch(baseUrl, "/api/profiles/jenny")).json();
  assert.equal(baseline.appliedPack, null);
  assert.deepEqual(baseline.savedPrompts, []);

  const created = await apiFetch(baseUrl, "/api/packs", {
    method: "POST",
    body: JSON.stringify(applicablePack())
  });
  assert.equal(created.status, 201);

  const spawn = await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/spawn`, {
    name: "Jenny",
    short_name: "Jenny",
    system_prompt: "Prompt original do jogo.",
    commands: []
  });
  assert.equal(spawn.status, 200);
  const npcId = (await spawn.json()).npc_id;
  const agent = store.get(npcId);
  assert.equal(agent.systemPrompt, "Prompt original do jogo.");

  const applied = await apiFetch(baseUrl, "/api/packs/luna/apply", {
    method: "POST",
    body: JSON.stringify({
      profileId: "jenny",
      personaId: "luna",
      presetId: "cozy",
      promptIds: ["hello"],
      skillIds: ["dialogo-enxuto", "humor-leve"]
    })
  });
  assert.equal(applied.status, 200);
  const appliedData = await applied.json();
  assert.equal(appliedData.profile.appliedPack.packId, "luna");
  assert.equal(appliedData.profile.appliedPack.personaName, "Luna");
  assert.equal(appliedData.profile.appliedPack.promptCount, 1);
  assert.equal(appliedData.profile.appliedPack.skillCount, 2);
  assert.deepEqual(appliedData.profile.appliedPack.skillIds, ["dialogo-enxuto", "humor-leve"]);
  assert.equal(appliedData.profile.appliedPack.kind, "mixed");
  assert.equal(appliedData.profile.preset, "balanced");
  assert.equal(appliedData.profile.overrides.temperature, 0.7);
  assert.equal(appliedData.profile.savedPrompts.length, 1);
  assert.equal(appliedData.profile.hasCustomPrompt, true);
  assert.match(agent.systemPrompt, /Você é Luna, uma companheira curiosa\./);
  assert.match(agent.systemPrompt, /\[Orbe content skills/);
  assert.match(agent.systemPrompt, /Diálogo enxuto/);
  assert.match(agent.systemPrompt, /Use falas curtas/);
  assert.ok(agent.systemPrompt.length <= 8000);
  assert.equal(agent.preset, "balanced");

  const listed = await (await apiFetch(baseUrl, "/api/profiles")).json();
  const jenny = listed.profiles.find((profile) => profile.id === "jenny");
  assert.equal(jenny.appliedPack.packId, "luna");
  assert.equal(jenny.savedPrompts[0].id, "hello");

  const noSelection = await apiFetch(baseUrl, "/api/packs/luna/apply", {
    method: "POST",
    body: JSON.stringify({ profileId: "jenny" })
  });
  assert.equal(noSelection.status, 400);
  assert.match((await noSelection.json()).message, /escolha/i);

  const invalidPersona = await apiFetch(baseUrl, "/api/packs/luna/apply", {
    method: "POST",
    body: JSON.stringify({ profileId: "jenny", personaId: "mira" })
  });
  assert.equal(invalidPersona.status, 400);

  const invalidSkill = await apiFetch(baseUrl, "/api/packs/luna/apply", {
    method: "POST",
    body: JSON.stringify({ profileId: "jenny", skillIds: ["nao-existe"] })
  });
  assert.equal(invalidSkill.status, 400);
  assert.match((await invalidSkill.json()).message, /skill/i);

  const missingProfile = await apiFetch(baseUrl, "/api/packs/luna/apply", {
    method: "POST",
    body: JSON.stringify({ profileId: "nao-existe", personaId: "luna" })
  });
  assert.equal(missingProfile.status, 404);

  const missingPack = await apiFetch(baseUrl, "/api/packs/nao-existe/apply", {
    method: "POST",
    body: JSON.stringify({ profileId: "jenny" })
  });
  assert.equal(missingPack.status, 404);

  const reverted = await apiFetch(baseUrl, "/api/profiles/jenny/revert-pack", { method: "POST" });
  assert.equal(reverted.status, 200);
  const revertedData = await reverted.json();
  assert.equal(revertedData.profile.appliedPack, null);
  assert.equal(revertedData.profile.tagline, baseline.tagline);
  assert.equal(revertedData.profile.preset, baseline.preset);
  assert.deepEqual(revertedData.profile.overrides, baseline.overrides);
  assert.deepEqual(revertedData.profile.savedPrompts, []);
  assert.equal(agent.systemPrompt, "Prompt original do jogo.");

  const secondRevert = await apiFetch(baseUrl, "/api/profiles/jenny/revert-pack", { method: "POST" });
  assert.equal(secondRevert.status, 409);
});

test("API aplica skills sem trocar a persona e reverte o prompt", async (t) => {
  const store = new AgentStore();
  const { gateway, baseUrl } = await startGateway({}, { store });
  t.after(() => gateway.close());

  const created = await apiFetch(baseUrl, "/api/packs", {
    method: "POST",
    body: JSON.stringify(applicablePack())
  });
  assert.equal(created.status, 201);

  const spawn = await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/spawn`, {
    name: "Jenny",
    short_name: "Jenny",
    system_prompt: "Prompt original do jogo.",
    commands: []
  });
  assert.equal(spawn.status, 200);
  const npcId = (await spawn.json()).npc_id;
  const agent = store.get(npcId);

  const applied = await apiFetch(baseUrl, "/api/packs/luna/apply", {
    method: "POST",
    body: JSON.stringify({ profileId: "jenny", skillIds: ["humor-leve"] })
  });
  assert.equal(applied.status, 200);
  const data = await applied.json();
  assert.equal(data.profile.appliedPack.personaId, "");
  assert.equal(data.profile.appliedPack.skillCount, 1);
  assert.deepEqual(data.profile.appliedPack.skillIds, ["humor-leve"]);
  assert.match(agent.systemPrompt, /^Prompt original do jogo\./);
  assert.match(agent.systemPrompt, /Humor leve/);

  const reverted = await apiFetch(baseUrl, "/api/profiles/jenny/revert-pack", { method: "POST" });
  assert.equal(reverted.status, 200);
  assert.equal((await reverted.json()).profile.hasCustomPrompt, false);
  assert.equal(agent.systemPrompt, "Prompt original do jogo.");
});

test("API do Orbe Tools lista, serve capa e instala pacotes", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "orbe-tools-api-"));
  const catalogDir = path.join(root, "catalog");
  fs.mkdirSync(path.join(catalogDir, "packs"), { recursive: true });
  const pack = minimalPack({
    cover: "cover",
    media: [
      {
        id: "cover",
        name: "cover.png",
        type: "image/png",
        data: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
      }
    ]
  });
  fs.writeFileSync(path.join(catalogDir, "packs", "luna.orbe"), `${JSON.stringify(pack, null, 2)}\n`, "utf8");
  fs.writeFileSync(
    path.join(catalogDir, "catalog.json"),
    `${JSON.stringify({
      format: "orbe-tools",
      schemaVersion: 1,
      updatedAt: "2026-12-02T12:00:00.000Z",
      packs: [{ id: "luna", file: "packs/luna.orbe", featured: true }]
    }, null, 2)}\n`,
    "utf8"
  );

  const { gateway, baseUrl } = await startGateway({}, { catalogDir });
  t.after(async () => {
    await gateway.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  const listed = await apiFetch(baseUrl, "/api/tools");
  assert.equal(listed.status, 200);
  const listedData = await listed.json();
  assert.equal(listedData.format, "orbe-tools");
  assert.equal(listedData.packs.length, 1);
  assert.equal(listedData.packs[0].id, "luna");
  assert.equal(listedData.packs[0].featured, true);
  assert.equal(listedData.packs[0].cover, "/api/tools/luna/cover");
  assert.equal(listedData.stats.available, 1);
  assert.equal(listedData.stats.installed, 0);

  const cover = await fetch(`${baseUrl}/api/tools/luna/cover`);
  assert.equal(cover.status, 200);
  assert.equal(cover.headers.get("content-type"), "image/png");
  assert.ok((await cover.arrayBuffer()).byteLength > 8);

  const installed = await apiFetch(baseUrl, "/api/tools/install", {
    method: "POST",
    body: JSON.stringify({ id: "luna" })
  });
  assert.equal(installed.status, 201);
  assert.equal((await installed.json()).pack.id, "luna");

  const afterInstall = await (await apiFetch(baseUrl, "/api/tools")).json();
  assert.equal(afterInstall.stats.installed, 1);
  assert.equal(afterInstall.packs[0].installed, true);

  const conflict = await apiFetch(baseUrl, "/api/tools/install", {
    method: "POST",
    body: JSON.stringify({ id: "luna" })
  });
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).code, "exists");

  const replaced = await apiFetch(baseUrl, "/api/tools/install", {
    method: "POST",
    body: JSON.stringify({ id: "luna", replace: true })
  });
  assert.equal(replaced.status, 201);

  const missingId = await apiFetch(baseUrl, "/api/tools/install", {
    method: "POST",
    body: JSON.stringify({})
  });
  assert.equal(missingId.status, 400);

  const noHeader = await fetch(`${baseUrl}/api/tools`);
  assert.equal(noHeader.status, 403);
});

test("API de pacotes exige o cabeçalho da interface", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const response = await fetch(`${baseUrl}/api/packs`);
  assert.equal(response.status, 403);
  assert.match((await response.json()).message, /cabeçalho/);
});

test("preset inicial vale para perfis novos sem alterar os existentes", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const update = await apiFetch(baseUrl, "/api/settings", {
    method: "PUT",
    body: JSON.stringify({ defaultPreset: "immersive" })
  });
  assert.equal(update.status, 200);

  const spawn = await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/spawn`, {
    name: "Nova",
    short_name: "Nova"
  });
  assert.equal(spawn.status, 200);

  const { profiles } = await (await apiFetch(baseUrl, "/api/profiles")).json();
  const nova = profiles.find((profile) => profile.id === "nova");
  const jenny = profiles.find((profile) => profile.id === "jenny");
  assert.equal(nova.preset, "immersive");
  assert.equal(jenny.preset, "balanced");
});
test("presets usam metade dos núcleos e mantêm o modelo carregado", () => {
  const presets = presetList();
  const economical = presets.find((preset) => preset.id === "economical");
  assert.equal(economical.numThreadAuto, true);
  assert.equal(economical.options.numThread, autoThreadCount());
  assert.equal(economical.options.numCtx, 2048);
  assert.equal(economical.options.numPredict, 80);

  const base = { llm: { model: "modelo-teste", timeoutMs: 1000, keepAlive: "5m" } };
  const balanced = resolveLlmSettings(base, { preset: "balanced", overrides: {} });
  assert.equal(balanced.options.num_thread, autoThreadCount());
  assert.equal(balanced.options.num_ctx, 4096);
  assert.equal(balanced.options.num_predict, 120);
  assert.equal(balanced.keepAlive, "10m");

  const custom = resolveLlmSettings(base, { preset: "economical", overrides: { numThread: 3 } });
  assert.equal(custom.options.num_thread, 3);
});

test("API testa conversa e persiste o histórico", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const response = await apiFetch(baseUrl, "/api/test-chat", {
    method: "POST",
    body: JSON.stringify({ profileId: "jenny", message: "Oi!" })
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.match(data.message, /Jenny/);
  assert.equal(data.profile.historyCount, 2);

  const history = await (await apiFetch(baseUrl, "/api/profiles/jenny/history")).json();
  assert.equal(history.messages.length, 2);
  assert.equal(history.messages[0].role, "user");
  assert.equal(history.messages[1].role, "assistant");

  const cleared = await apiFetch(baseUrl, "/api/profiles/jenny/history", { method: "DELETE" });
  assert.equal(cleared.status, 200);
  const after = await (await apiFetch(baseUrl, "/api/profiles/jenny/history")).json();
  assert.equal(after.messages.length, 0);
});

test("API transmite o chat de teste em NDJSON e mantém o histórico", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const response = await apiFetch(baseUrl, "/api/test-chat/stream", {
    method: "POST",
    body: JSON.stringify({ profileId: "jenny", message: "Oi, tudo bem?" })
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /application\/x-ndjson/);

  const events = await readNdjson(response);
  assert.equal(events[0].type, "start");
  assert.equal(events[0].regenerate, false);
  assert.ok(events.some((event) => event.type === "delta" && event.text));
  const done = events.find((event) => event.type === "done");
  assert.ok(done);
  assert.match(done.message, /Jenny/);
  assert.equal(done.profile.historyCount, 2);

  const history = await (await apiFetch(baseUrl, "/api/profiles/jenny/history")).json();
  assert.equal(history.messages.length, 2);
  assert.equal(history.messages[0].role, "user");
  assert.equal(history.messages[0].source, "test");
  assert.equal(history.messages[1].role, "assistant");
  assert.equal(history.messages[1].source, "test");
});

test("API do inspetor mostra prompt, mensagens e ferramentas sem chamar o modelo", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const response = await apiFetch(baseUrl, "/api/test-chat/inspect", {
    method: "POST",
    body: JSON.stringify({ profileId: "jenny", message: "Conte sobre o jardim." })
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.match(data.systemPrompt, /Jenny/);
  assert.ok(Array.isArray(data.messages));
  assert.ok(data.messages.length >= 2);
  assert.ok(Array.isArray(data.tools));
  assert.equal(data.mode, "mock");
  assert.equal(data.settings.preset, "balanced");
  assert.equal(data.profile.id, "jenny");
  assert.match(data.messages.at(-1).content, /Conte sobre o jardim/);

  const history = await (await apiFetch(baseUrl, "/api/profiles/jenny/history")).json();
  assert.equal(history.messages.length, 0);
});

test("API regenera a última resposta de teste sem duplicar o histórico", async (t) => {
  let streamCalls = 0;
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      const parsed = JSON.parse(body);
      if (!parsed.stream) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ message: { content: JSON.stringify({ message: "Retry inesperado", command: [] }) } }));
        return;
      }
      streamCalls += 1;
      const text = streamCalls === 1
        ? "Primeira resposta sobre o jardim."
        : "Segunda resposta sobre o jardim.";
      res.writeHead(200, { "content-type": "application/x-ndjson" });
      res.write(`${JSON.stringify({
        message: { content: JSON.stringify({ message: text, command: [] }) },
        done: false
      })}\n`);
      res.end(`${JSON.stringify({ done: true, eval_count: 8 })}\n`);
    });
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));
  const { port } = fake.address();

  const { gateway, baseUrl } = await startGateway({
    llm: { mode: "ollama", ollamaUrl: `http://127.0.0.1:${port}`, model: "modelo-teste" }
  });
  t.after(() => gateway.close());

  const first = await apiFetch(baseUrl, "/api/test-chat/stream", {
    method: "POST",
    body: JSON.stringify({ profileId: "jenny", message: "Conte sobre o jardim." })
  });
  const firstEvents = await readNdjson(first);
  assert.equal(firstEvents.find((event) => event.type === "done").message, "Primeira resposta sobre o jardim.");

  const regenerate = await apiFetch(baseUrl, "/api/test-chat/regenerate", {
    method: "POST",
    body: JSON.stringify({ profileId: "jenny" })
  });
  assert.equal(regenerate.status, 200);
  const events = await readNdjson(regenerate);
  const done = events.find((event) => event.type === "done");
  assert.equal(done.message, "Segunda resposta sobre o jardim.");

  const history = await (await apiFetch(baseUrl, "/api/profiles/jenny/history")).json();
  assert.equal(history.messages.length, 2);
  assert.equal(history.messages[0].role, "user");
  assert.equal(history.messages[1].content, "Segunda resposta sobre o jardim.");
  assert.equal(streamCalls, 2);
});

test("API compara modelos no modo Ollama e recusa nos outros modos", async (t) => {
  const fake = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      const parsed = JSON.parse(body);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        message: { content: JSON.stringify({ message: `Resposta de ${parsed.model}`, command: [] }) },
        eval_count: 5,
        prompt_eval_count: 3
      }));
    });
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));
  const { port } = fake.address();

  const { gateway, baseUrl } = await startGateway({
    llm: { mode: "ollama", ollamaUrl: `http://127.0.0.1:${port}`, model: "modelo-teste" }
  });
  t.after(() => gateway.close());

  const response = await apiFetch(baseUrl, "/api/test-chat/compare", {
    method: "POST",
    body: JSON.stringify({
      profileId: "jenny",
      message: "Qual é o seu lugar favorito?",
      models: ["modelo-a", "modelo-b"]
    })
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.results.length, 2);
  assert.deepEqual(data.results.map((result) => result.model), ["modelo-a", "modelo-b"]);
  assert.ok(data.results.every((result) => result.ok));
  assert.match(data.results[0].message, /modelo-a/);
  assert.match(data.results[1].message, /modelo-b/);

  const history = await (await apiFetch(baseUrl, "/api/profiles/jenny/history")).json();
  assert.equal(history.messages.length, 0);
});

test("API recusa comparação fora do modo Ollama", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const response = await apiFetch(baseUrl, "/api/test-chat/compare", {
    method: "POST",
    body: JSON.stringify({ profileId: "jenny", message: "Oi!", models: ["modelo-a"] })
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).message, /Ollama/i);
});

test("API cancela o stream quando o cliente fecha a conexão", async (t) => {
  const fake = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "application/x-ndjson" });
    res.write(`${JSON.stringify({
      message: { content: "{\"message\":\"Primeira parte" },
      done: false
    })}\n`);
    req.on("close", () => res.end());
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));
  const { port } = fake.address();

  const { gateway, baseUrl } = await startGateway({
    llm: { mode: "ollama", ollamaUrl: `http://127.0.0.1:${port}`, model: "modelo-teste" }
  });
  t.after(() => gateway.close());

  const controller = new AbortController();
  const response = await fetch(`${baseUrl}/api/test-chat/stream`, {
    method: "POST",
    headers: { "x-orbe-ui": "1", "content-type": "application/json" },
    body: JSON.stringify({ profileId: "jenny", message: "Conte uma história." }),
    signal: controller.signal
  });
  assert.equal(response.status, 200);
  const reader = response.body.getReader();
  assert.equal(JSON.parse(await readLine(reader)).type, "start");
  assert.equal(JSON.parse(await readLine(reader)).type, "delta");
  controller.abort();

  await new Promise((resolve) => setTimeout(resolve, 120));
  const history = await (await apiFetch(baseUrl, "/api/profiles/jenny/history")).json();
  assert.equal(history.messages.length, 1);
  assert.equal(history.messages[0].role, "user");
  assert.equal(history.messages[0].source, "test");
});

test("histórico de teste não contamina o contexto do jogo", async (t) => {
  let capturedHistory;
  const llm = {
    generate: async ({ history }) => {
      capturedHistory = history;
      return { message: "Resposta do jogo", command: [] };
    }
  };
  const { gateway, baseUrl } = await startGateway({}, { llm });
  t.after(() => gateway.close());

  const testChat = await apiFetch(baseUrl, "/api/test-chat", {
    method: "POST",
    body: JSON.stringify({ profileId: "jenny", message: "Mensagem de teste" })
  });
  assert.equal(testChat.status, 200);

  const spawn = await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/spawn`, {
    name: "Jenny",
    short_name: "Jenny",
    character_description: "Uma companheira.",
    system_prompt: "Responda em português.",
    commands: []
  });
  assert.equal(spawn.status, 200);
  const { npc_id } = await spawn.json();

  const { reader, controller } = await openStream(baseUrl);
  t.after(() => controller.abort());

  const chat = await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/${npc_id}/chat`, {
    sender_name: "Steve",
    sender_message: "Oi, Jenny.",
    game_state_info: "Dia ensolarado"
  });
  assert.equal(chat.status, 200);
  await readLine(reader);

  assert.deepEqual(capturedHistory, [{ role: "user", content: "Steve: Oi, Jenny." }]);
});

test("warmup aquece a personagem principal sem histórico", async (t) => {
  let warmed = null;
  const llm = {
    warmup: async ({ agent }) => {
      warmed = agent;
      return true;
    },
    generate: async () => ({ message: "ok", command: [] })
  };
  const { gateway } = await startGateway({ llm: { mode: "ollama" } }, { llm });
  t.after(() => gateway.close());

  assert.equal(await gateway.warmup(), true);
  assert.equal(warmed.name, "Jenny");
  assert.deepEqual(warmed.history, []);
});

test("API alterna o backend e persiste a escolha", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const response = await apiFetch(baseUrl, "/api/settings", {
    method: "PUT",
    body: JSON.stringify({ llmMode: "ollama" })
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.settings.llmMode, "ollama");

  const status = await (await apiFetch(baseUrl, "/api/status")).json();
  assert.equal(status.gateway.mode, "ollama");
});

test("API salva o idioma da interface e rejeita idioma inválido", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const response = await apiFetch(baseUrl, "/api/settings", {
    method: "PUT",
    body: JSON.stringify({ language: "ru" })
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.settings.language, "ru");

  const invalid = await apiFetch(baseUrl, "/api/settings", {
    method: "PUT",
    body: JSON.stringify({ language: "fr" })
  });
  assert.equal(invalid.status, 200);
  assert.equal((await invalid.json()).settings.language, "ru");

  const status = await (await apiFetch(baseUrl, "/api/status")).json();
  assert.equal(status.settings.language, "ru");

  const automatic = await apiFetch(baseUrl, "/api/settings", {
    method: "PUT",
    body: JSON.stringify({ language: "auto" })
  });
  assert.equal(automatic.status, 200);
  assert.equal((await automatic.json()).settings.language, "auto");
});

test("API lista e normaliza os modelos do Ollama", async (t) => {
  const fake = http.createServer((req, res) => {
    if (req.url !== "/api/tags") {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      models: [
        {
          name: "qwen2.5:3b",
          size: 123456,
          details: { parameter_size: "3B", quantization_level: "Q4_K_M", family: "qwen2" }
        }
      ]
    }));
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const { gateway, baseUrl } = await startGateway({
    llm: { mode: "ollama", ollamaUrl: `http://127.0.0.1:${port}` }
  });
  t.after(() => gateway.close());

  const response = await apiFetch(baseUrl, "/api/models?refresh=1");
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.online, true);
  assert.equal(data.models.length, 1);
  assert.equal(data.models[0].name, "qwen2.5:3b");
  assert.equal(data.models[0].parameterSize, "3B");
});

test("API do gerenciador do Ollama cobre status, download, remoção, benchmark e unload", async (t) => {
  const calls = [];
  const stub = {
    status: async () => ({
      online: true,
      starting: false,
      stopping: false,
      version: "0.5.4",
      url: "http://127.0.0.1:11434",
      managed: false,
      local: true,
      canStart: true,
      canStop: false,
      error: "",
      models: [{ name: "qwen2.5:3b", size: 1900000000, parameterSize: "3B" }],
      loaded: [{ name: "qwen2.5:3b", sizeVram: 0 }],
      disk: { modelsBytes: 1900000000, modelsCount: 1, path: "C:\\Users\\teste\\.ollama\\models", pathKnown: true, freeBytes: 10, totalBytes: 20 }
    }),
    start: async () => { calls.push(["start"]); return { ok: true, started: true }; },
    stop: async () => { calls.push(["stop"]); return { ok: false, managed: false, error: "iniciado fora" }; },
    pull: async (model, { onProgress }) => {
      calls.push(["pull", model]);
      onProgress?.({ model, status: "downloading", percent: 50, completed: 50, total: 100 });
      return { ok: true, model, status: "success", bytes: 100 };
    },
    remove: async (model) => { calls.push(["remove", model]); return { ok: true, model }; },
    unload: async (model) => { calls.push(["unload", model]); return { ok: true, model }; },
    benchmark: async (model) => {
      calls.push(["benchmark", model]);
      return {
        ok: true,
        model,
        runs: [{ index: 1, tokensPerSecond: 12.5 }],
        summary: { runs: 1, averageTokensPerSecond: 12.5, bestTokensPerSecond: 12.5 }
      };
    }
  };
  const { gateway, baseUrl } = await startGateway(
    { llm: { mode: "ollama" } },
    { ollamaManager: stub }
  );
  t.after(() => gateway.close());

  const status = await (await apiFetch(baseUrl, "/api/ollama/status?refresh=1")).json();
  assert.equal(status.online, true);
  assert.equal(status.version, "0.5.4");
  assert.equal(status.models[0].name, "qwen2.5:3b");
  assert.equal(status.keepAlive, "");

  const saved = await apiFetch(baseUrl, "/api/settings", {
    method: "PUT",
    body: JSON.stringify({ ollamaKeepAlive: "30m" })
  });
  assert.equal((await saved.json()).settings.ollamaKeepAlive, "30m");
  const after = await (await apiFetch(baseUrl, "/api/ollama/status")).json();
  assert.equal(after.keepAlive, "30m");

  const pull = await apiFetch(baseUrl, "/api/ollama/pull", {
    method: "POST",
    body: JSON.stringify({ model: "qwen2.5:3b" })
  });
  assert.equal(pull.status, 200);
  const events = (await pull.text()).trim().split("\n").map((line) => JSON.parse(line));
  assert.equal(events[0].type, "start");
  assert.equal(events[1].type, "progress");
  assert.equal(events[1].percent, 50);
  assert.equal(events[2].type, "done");
  assert.equal(events[2].model, "qwen2.5:3b");

  const invalid = await apiFetch(baseUrl, "/api/ollama/pull", {
    method: "POST",
    body: JSON.stringify({ model: "../fora" })
  });
  assert.equal(invalid.status, 400);

  assert.equal((await apiFetch(baseUrl, "/api/ollama/remove", {
    method: "POST",
    body: JSON.stringify({ model: "qwen2.5:3b" })
  })).status, 200);
  assert.equal((await apiFetch(baseUrl, "/api/ollama/unload", {
    method: "POST",
    body: JSON.stringify({ model: "qwen2.5:3b" })
  })).status, 200);
  const benchmark = await (await apiFetch(baseUrl, "/api/ollama/benchmark", {
    method: "POST",
    body: JSON.stringify({ model: "qwen2.5:3b", runs: 1 })
  })).json();
  assert.equal(benchmark.summary.averageTokensPerSecond, 12.5);
  assert.equal((await apiFetch(baseUrl, "/api/ollama/start", { method: "POST" })).status, 200);
  assert.equal((await apiFetch(baseUrl, "/api/ollama/stop", { method: "POST" })).status, 409);
  assert.deepEqual(calls.map(([name]) => name), ["pull", "remove", "unload", "benchmark", "start", "stop"]);
});

test("keep_alive explícito substitui o valor do preset", () => {
  const settings = resolveLlmSettings(
    { llm: { mode: "ollama", model: "qwen2.5:3b", keepAliveOverride: "30m" } },
    { preset: "balanced" }
  );
  assert.equal(settings.keepAlive, "30m");
  const automatic = resolveLlmSettings(
    { llm: { mode: "ollama", model: "qwen2.5:3b", keepAliveOverride: "" } },
    { preset: "immersive" }
  );
  assert.equal(automatic.keepAlive, "15m");
  const forever = resolveLlmSettings(
    { llm: { mode: "ollama", model: "qwen2.5:3b", keepAliveOverride: "-1" } },
    { preset: "balanced" }
  );
  assert.equal(forever.keepAlive, -1);
  const unload = resolveLlmSettings(
    { llm: { mode: "ollama", model: "qwen2.5:3b", keepAliveOverride: "0" } },
    { preset: "balanced" }
  );
  assert.equal(unload.keepAlive, 0);
});

test("SecretsStore grava, recarrega e nunca devolve a chave", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jennyai-secrets-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const store = new SecretsStore(dir, silentLog, {});
  assert.equal(store.has("openai"), false);
  assert.equal(store.set("openai", "  sk-teste-123  "), true);
  assert.equal(store.get("openai"), "sk-teste-123");
  assert.deepEqual(store.publicState(), {
    openai: true,
    openrouter: false,
    groq: false,
    deepseek: false,
    xai: false,
    nvidia: false,
    custom: false,
    gemini: false
  });
  assert.doesNotMatch(JSON.stringify(store.publicState()), /sk-teste/);
  assert.deepEqual(store.encryptionState(), {
    backend: "plaintext",
    available: false,
    encrypted: false,
    unreadable: []
  });

  const reloaded = new SecretsStore(dir, silentLog, {});
  assert.equal(reloaded.get("openai"), "sk-teste-123");
  assert.equal(reloaded.clear("openai"), true);
  assert.equal(reloaded.has("openai"), false);

  const fromEnv = new SecretsStore(dir, silentLog, { GEMINI_API_KEY: "env-gemini" });
  assert.equal(fromEnv.get("gemini"), "env-gemini");
  assert.equal(fromEnv.fromEnvironment("gemini"), true);
  assert.equal(fromEnv.publicState().gemini, true);
});

test("modelo de nuvem ignora o modelo local do perfil", () => {
  const config = {
    llm: { mode: "openai", openaiModel: "gpt-4o-mini", model: "qwen2.5:7b", timeoutMs: 1000 }
  };
  const settings = resolveLlmSettings(config, {
    model: "qwen2.5:1.5b",
    preset: "balanced",
    overrides: {}
  });
  assert.equal(settings.model, "gpt-4o-mini");
});

test("adaptador OpenAI-compatível envia chave, modelo e lê a resposta", async (t) => {
  let captured = null;
  const fake = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    captured = { url: req.url, headers: req.headers, body: JSON.parse(body) };
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      model: "modelo-nuvem",
      choices: [{ message: { content: JSON.stringify({ message: "Olá do provedor.", command: [] }) } }],
      usage: { prompt_tokens: 12, completion_tokens: 7 }
    }));
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const config = {
    llm: {
      mode: "openai",
      openaiUrl: `http://127.0.0.1:${port}/v1`,
      openaiModel: "modelo-nuvem",
      model: "qwen2.5:7b",
      timeoutMs: 5000
    }
  };
  // O endereço local não corresponde a nenhum atalho, então a chave usada é
  // a do provedor "custom"; a chave "openai" não deve vazar para outro host.
  const llm = createLlm(config, silentLog, { get: (provider) => (provider === "custom" ? "sk-fake" : "") });
  const result = await llm.generate({
    agent: { name: "Jenny", shortName: "Jenny", systemPrompt: "Você é Jenny.", commands: [] },
    userMessage: "Oi!",
    senderName: "Você",
    gameState: "",
    history: [{ role: "user", content: "Você: Oi!" }]
  });

  assert.equal(captured.url, "/v1/chat/completions");
  assert.equal(captured.headers.authorization, "Bearer sk-fake");
  assert.equal(captured.body.model, "modelo-nuvem");
  assert.deepEqual(captured.body.response_format, { type: "json_object" });
  assert.equal(result.message, "Olá do provedor.");
  assert.equal(result.stats.provider, "openai");
  assert.equal(result.stats.promptTokens, 12);
  assert.equal(result.stats.outputTokens, 7);
});

test("adaptador OpenAI-compatível lê streaming SSE", async (t) => {
  let captured = null;
  const fake = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    captured = JSON.parse(body);
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(`data: ${JSON.stringify({ model: "modelo-nuvem", choices: [{ delta: { content: '{"mess' } }] })}\n\n`);
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'age":"Oi do stream.","command":[]}' } }] })}\n\n`);
    res.end("data: [DONE]\n\n");
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const config = {
    llm: {
      mode: "openai",
      openaiUrl: `http://127.0.0.1:${port}/v1`,
      openaiModel: "modelo-nuvem",
      model: "qwen2.5:7b",
      timeoutMs: 5000
    }
  };
  const llm = createLlm(config, silentLog, { get: (provider) => (provider === "custom" ? "sk-fake" : "") });
  const deltas = [];
  const result = await llm.stream({
    agent: { name: "Jenny", shortName: "Jenny", systemPrompt: "Você é Jenny.", commands: [] },
    userMessage: "Oi!",
    senderName: "Você",
    gameState: "",
    history: [{ role: "user", content: "Você: Oi!" }],
    onDelta: (text) => deltas.push(text)
  });

  assert.equal(captured.stream, true);
  assert.equal(result.message, "Oi do stream.");
  assert.equal(deltas.join(""), "Oi do stream.");
  assert.equal(result.stats.provider, "openai");
});

test("adaptador OpenAI-compatível repete sem response_format quando necessário", async (t) => {
  const bodies = [];
  const fake = http.createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    bodies.push(body);
    if (body.response_format) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "response_format is not supported" } }));
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ message: "Funcionou sem o campo.", command: [] }) } }]
    }));
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const config = {
    llm: {
      mode: "openai",
      openaiUrl: `http://127.0.0.1:${port}/v1`,
      openaiModel: "modelo-local",
      model: "qwen2.5:7b",
      timeoutMs: 5000
    }
  };
  const llm = createLlm(config, silentLog, { get: () => "" });
  const result = await llm.generate({
    agent: { name: "Jenny", shortName: "Jenny", systemPrompt: "Você é Jenny.", commands: [] },
    userMessage: "Oi!",
    senderName: "Você",
    gameState: "",
    history: [{ role: "user", content: "Você: Oi!" }]
  });

  assert.equal(bodies.length, 2);
  assert.ok(bodies[0].response_format);
  assert.equal(bodies[1].response_format, undefined);
  assert.equal(result.message, "Funcionou sem o campo.");
});

test("adaptador Gemini envia systemInstruction, chave e lê candidatos", async (t) => {
  let captured = null;
  const fake = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    captured = { url: req.url, headers: req.headers, body: JSON.parse(body) };
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      candidates: [{
        content: { parts: [{ text: JSON.stringify({ message: "Oi do Gemini.", command: [] }) }] },
        finishReason: "STOP"
      }],
      usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 9 }
    }));
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const config = {
    llm: {
      mode: "gemini",
      geminiUrl: `http://127.0.0.1:${port}/v1beta`,
      geminiModel: "gemini-2.0-flash",
      model: "qwen2.5:7b",
      timeoutMs: 5000
    }
  };
  const llm = createLlm(config, silentLog, { get: (provider) => (provider === "gemini" ? "gem-key" : "") });
  const result = await llm.generate({
    agent: { name: "Jenny", shortName: "Jenny", systemPrompt: "Você é Jenny.", commands: [] },
    userMessage: "Oi!",
    senderName: "Você",
    gameState: "Dia ensolarado",
    history: [{ role: "user", content: "Você: Oi!" }]
  });

  assert.equal(captured.url, "/v1beta/models/gemini-2.0-flash:generateContent");
  assert.equal(captured.headers["x-goog-api-key"], "gem-key");
  assert.match(captured.body.systemInstruction.parts[0].text, /Jenny/);
  assert.match(captured.body.systemInstruction.parts[0].text, /Você/);
  assert.equal(captured.body.contents.at(-1).role, "user");
  assert.match(captured.body.contents.at(-1).parts[0].text, /responda à última mensagem/i);
  assert.equal(captured.body.generationConfig.responseMimeType, "application/json");
  assert.equal(result.message, "Oi do Gemini.");
  assert.equal(result.stats.provider, "gemini");
  assert.equal(result.stats.promptTokens, 20);
});

test("adaptador Gemini lê streaming SSE com alt=sse", async (t) => {
  let captured = null;
  const fake = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    captured = { url: req.url, body: JSON.parse(body) };
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"mess' }] } }] })}\n\n`);
    res.write(`data: ${JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'age":"Oi do Gemini stream.","command":[]}' }] } }],
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 4 }
    })}\n\n`);
    res.end();
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const config = {
    llm: {
      mode: "gemini",
      geminiUrl: `http://127.0.0.1:${port}/v1beta`,
      geminiModel: "gemini-2.0-flash",
      model: "qwen2.5:7b",
      timeoutMs: 5000
    }
  };
  const llm = createLlm(config, silentLog, { get: (provider) => (provider === "gemini" ? "gem-key" : "") });
  const deltas = [];
  const result = await llm.stream({
    agent: { name: "Jenny", shortName: "Jenny", systemPrompt: "Você é Jenny.", commands: [] },
    userMessage: "Oi!",
    senderName: "Você",
    gameState: "",
    history: [{ role: "user", content: "Você: Oi!" }],
    onDelta: (text) => deltas.push(text)
  });

  assert.equal(captured.url, "/v1beta/models/gemini-2.0-flash:streamGenerateContent?alt=sse");
  assert.equal(captured.body.generationConfig.responseMimeType, "application/json");
  assert.equal(result.message, "Oi do Gemini stream.");
  assert.equal(deltas.join(""), "Oi do Gemini stream.");
  assert.equal(result.stats.promptTokens, 10);
  assert.equal(result.stats.outputTokens, 4);
});

test("adaptador Gemini explica quando falta a chave", async () => {
  const config = {
    llm: {
      mode: "gemini",
      geminiUrl: "https://generativelanguage.googleapis.com/v1beta",
      geminiModel: "gemini-2.0-flash",
      model: "qwen2.5:7b",
      timeoutMs: 1000
    }
  };
  const llm = createLlm(config, silentLog, { get: () => "" });
  await assert.rejects(
    () => llm.generate({
      agent: { name: "Jenny", shortName: "Jenny", systemPrompt: "Você é Jenny.", commands: [] },
      userMessage: "Oi!",
      senderName: "Você",
      gameState: "",
      history: []
    }),
    /Chave da API do Gemini/
  );
});

test("API salva chave, alterna para OpenAI-compatível e lista modelos", async (t) => {
  const fake = http.createServer((req, res) => {
    if (req.url === "/v1/models") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        data: [
          { id: "modelo-nuvem" },
          { id: "modelo-gratis", pricing: { prompt: "0", completion: "0" } },
          { id: "modelo-pago", pricing: { prompt: "0.000001", completion: "0.000002" } }
        ]
      }));
      return;
    }
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { message: "not found" } }));
  });
  await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => fake.close(resolve)));

  const { port } = fake.address();
  const { gateway, baseUrl } = await startGateway({
    llm: {
      openaiUrl: `http://127.0.0.1:${port}/v1`,
      openaiModel: "modelo-nuvem"
    }
  }, { env: {} });
  t.after(() => gateway.close());

  const saved = await apiFetch(baseUrl, "/api/secrets", {
    method: "PUT",
    body: JSON.stringify({ provider: "custom", key: "sk-segredo" })
  });
  assert.equal(saved.status, 200);
  const savedData = await saved.json();
  assert.equal(savedData.configured.custom, true);
  assert.equal(savedData.configured.openai, false);
  assert.deepEqual(savedData.encryption, {
    backend: "plaintext",
    available: false,
    encrypted: false,
    unreadable: []
  });

  const settingsText = await (await apiFetch(baseUrl, "/api/settings")).text();
  assert.doesNotMatch(settingsText, /sk-segredo/);
  assert.match(settingsText, /"custom":true/);

  const tested = await apiFetch(baseUrl, "/api/providers/test", {
    method: "POST",
    body: JSON.stringify({ provider: "openai" })
  });
  assert.equal(tested.status, 200);
  const testData = await tested.json();
  assert.equal(testData.ok, true);
  assert.equal(testData.modelCount, 3);

  const switched = await apiFetch(baseUrl, "/api/settings", {
    method: "PUT",
    body: JSON.stringify({ llmMode: "openai" })
  });
  assert.equal(switched.status, 200);
  assert.equal((await switched.json()).settings.llmMode, "openai");

  const models = await (await apiFetch(baseUrl, "/api/models?refresh=1")).json();
  assert.equal(models.provider, "openai");
  assert.equal(models.online, true);
  assert.equal(models.models.find((model) => model.name === "modelo-nuvem")?.name, "modelo-nuvem");
  assert.equal(models.models.find((model) => model.name === "modelo-gratis")?.free, true);
  assert.equal(models.models.find((model) => model.name === "modelo-pago")?.free, false);

  const status = await (await apiFetch(baseUrl, "/api/status")).json();
  assert.equal(status.gateway.mode, "openai");
  assert.equal(status.provider.online, true);
  assert.equal(status.secrets.custom, true);
  assert.equal(status.secrets.openai, false);
  assert.equal(status.providers.openai.secretProvider, "custom");
  assert.equal(status.providers.openai.configured, true);
  assert.doesNotMatch(JSON.stringify(status), /sk-segredo/);
});

test("OpenAI-compatível sem chave explica que falta a chave", async (t) => {
  const { gateway, baseUrl } = await startGateway({}, { env: {} });
  t.after(() => gateway.close());

  await apiFetch(baseUrl, "/api/settings", {
    method: "PUT",
    body: JSON.stringify({ llmMode: "openai" })
  });

  const models = await (await apiFetch(baseUrl, "/api/models?refresh=1")).json();
  assert.equal(models.provider, "openai");
  assert.equal(models.configured, false);
  assert.equal(models.online, false);
  assert.match(models.error, /Chave da API do OpenAI não configurada/);
});

test("API permite selecionar Gemini sem chave e explica o erro no chat", async (t) => {
  const { gateway, baseUrl } = await startGateway({}, { env: {} });
  t.after(() => gateway.close());

  const response = await apiFetch(baseUrl, "/api/settings", {
    method: "PUT",
    body: JSON.stringify({ llmMode: "gemini" })
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).settings.llmMode, "gemini");

  const status = await (await apiFetch(baseUrl, "/api/status")).json();
  assert.equal(status.gateway.mode, "gemini");
  assert.equal(status.secrets.gemini, false);
  assert.equal(status.provider.configured, false);

  const chat = await apiFetch(baseUrl, "/api/test-chat", {
    method: "POST",
    body: JSON.stringify({ profileId: "jenny", message: "Oi!" })
  });
  assert.equal(chat.status, 502);
  assert.match((await chat.json()).message, /Chave da API do Gemini/i);
});

function fakeDpapi() {
  return {
    isAvailable: () => true,
    encrypt: (value) => `dpapi:${Buffer.from(String(value), "utf8").toString("base64")}`,
    decrypt: (value) => {
      const text = String(value);
      if (!text.startsWith("dpapi:")) throw new Error("texto cifrado inválido");
      return Buffer.from(text.slice(6), "base64").toString("utf8");
    }
  };
}

test("SecretsStore criptografa com DPAPI e não rebaixa o arquivo sem a chave", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jennyai-dpapi-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const store = new SecretsStore(dir, silentLog, {}, { crypto: fakeDpapi() });
  assert.equal(store.set("groq", "gsk-segredo"), true);
  assert.equal(store.set("openai", "sk-segredo"), true);

  const raw = fs.readFileSync(path.join(dir, "secrets.json"), "utf8");
  assert.match(raw, /"encryption": "dpapi"/);
  assert.doesNotMatch(raw, /gsk-segredo|sk-segredo/);

  const reloaded = new SecretsStore(dir, silentLog, {}, { crypto: fakeDpapi() });
  assert.equal(reloaded.get("groq"), "gsk-segredo");
  assert.equal(reloaded.get("openai"), "sk-segredo");
  assert.deepEqual(reloaded.encryptionState(), {
    backend: "dpapi",
    available: true,
    encrypted: true,
    unreadable: []
  });

  // Sem DPAPI (gateway rodando fora do Electron) as chaves não são expostas
  // nem substituídas por texto puro; o arquivo original continua cifrado.
  const withoutCrypto = new SecretsStore(dir, silentLog, {});
  assert.equal(withoutCrypto.has("groq"), false);
  assert.deepEqual(withoutCrypto.encryptionState().unreadable.sort(), ["groq", "openai"]);
  const before = fs.readFileSync(path.join(dir, "secrets.json"), "utf8");
  assert.equal(withoutCrypto.set("deepseek", "sk-nova"), false);
  assert.equal(fs.readFileSync(path.join(dir, "secrets.json"), "utf8"), before);

  // Remover uma chave ilegível é permitido; o restante continua cifrado.
  assert.equal(withoutCrypto.clear("groq"), true);
  const afterClear = fs.readFileSync(path.join(dir, "secrets.json"), "utf8");
  assert.match(afterClear, /"encryption": "dpapi"/);
  assert.doesNotMatch(afterClear, /"groq"/);
  assert.match(afterClear, /dpapi:/);

  assert.equal(withoutCrypto.clear("openai"), true);
  assert.match(fs.readFileSync(path.join(dir, "secrets.json"), "utf8"), /"encryption": "plaintext"/);
});

test("SecretsStore desfaz a chave quando a criptografia falha", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jennyai-dpapi-fail-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const broken = {
    isAvailable: () => true,
    encrypt: () => {
      throw new Error("DPAPI falhou");
    },
    decrypt: () => ""
  };
  const store = new SecretsStore(dir, silentLog, {}, { crypto: broken });
  assert.equal(store.set("openai", "sk-nao-salva"), false);
  assert.equal(store.has("openai"), false);
  assert.equal(fs.existsSync(path.join(dir, "secrets.json")), false);
});

test("gateway migra a chave antiga para o provedor do endereço salvo", async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "jennyai-migrate-key-"));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  const profiles = new ProfileStore(dataDir, silentLog);
  profiles.updateSettings({ openaiUrl: "https://api.groq.com/openai/v1" });
  fs.writeFileSync(path.join(dataDir, "secrets.json"), JSON.stringify({ openai: "sk-antiga" }), "utf8");

  const { gateway, baseUrl } = await startGateway({}, { dataDir, env: {} });
  t.after(() => gateway.close());

  const status = await (await apiFetch(baseUrl, "/api/status")).json();
  assert.equal(status.providers.openai.secretProvider, "groq");
  assert.equal(status.secrets.groq, true);
  assert.equal(status.secrets.openai, true);
});

test("SecretsStore migra o formato antigo e separa a chave pelo endereço", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jennyai-legacy-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, "secrets.json"), JSON.stringify({ openai: "sk-antiga" }), "utf8");

  const store = new SecretsStore(dir, silentLog, {}, {
    crypto: fakeDpapi(),
    openaiUrl: "https://api.groq.com/openai/v1"
  });
  assert.equal(store.get("groq"), "sk-antiga");
  assert.equal(store.get("openai"), "sk-antiga");
  assert.equal(store.encryptionState().encrypted, true);

  const raw = fs.readFileSync(path.join(dir, "secrets.json"), "utf8");
  assert.match(raw, /"version": 2/);
  assert.doesNotMatch(raw, /sk-antiga/);
});

test("backup valida formato e não inclui chaves de API", () => {
  const profiles = {
    version: 1,
    settings: { language: "es" },
    profiles: { jenny: { id: "jenny", name: "Jenny" } }
  };
  const backup = createBackup({ appVersion: "0.11.0", profiles, packs: [], now: 0 });
  assert.equal(backup.format, "orbe-backup");
  assert.equal(backup.schemaVersion, 1);
  assert.equal(backup.summary.profiles, 1);
  assert.equal(backup.createdAt, new Date(0).toISOString());
  assert.equal(Object.hasOwn(backup, "secrets"), false);

  const valid = validateBackup(backup);
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.errors, []);

  const invalid = validateBackup({ ...backup, format: "outro" });
  assert.equal(invalid.ok, false);
  assert.ok(invalid.errors.some((error) => error.path === "format"));
});

test("API exporta backup, restaura dados e cria cópia de segurança", async (t) => {
  const { gateway, baseUrl, dataDir } = await startGateway({}, { env: {} });
  t.after(() => gateway.close());

  await apiFetch(baseUrl, "/api/settings", {
    method: "PUT",
    body: JSON.stringify({ language: "es", defaultPreset: "immersive" })
  });

  const download = await apiFetch(baseUrl, "/api/backup");
  assert.equal(download.status, 200);
  assert.match(download.headers.get("content-disposition"), /attachment; filename="orbe-studio-backup-/);
  const backup = await download.json();
  assert.equal(backup.format, "orbe-backup");
  assert.equal(backup.profiles.settings.language, "es");
  assert.doesNotMatch(JSON.stringify(backup), /sk-|secrets\.json/i);

  await apiFetch(baseUrl, "/api/settings", {
    method: "PUT",
    body: JSON.stringify({ language: "en", defaultPreset: "economical" })
  });

  const invalid = await apiFetch(baseUrl, "/api/restore", {
    method: "POST",
    body: JSON.stringify({ backup: { format: "outro" } })
  });
  assert.equal(invalid.status, 400);

  const restored = await apiFetch(baseUrl, "/api/restore", {
    method: "POST",
    body: JSON.stringify({ backup })
  });
  assert.equal(restored.status, 200);
  const result = await restored.json();
  assert.equal(result.ok, true);
  assert.match(result.safetyBackup, /^pre-restore-.+\.json$/);
  assert.ok(fs.existsSync(path.join(dataDir, "backups", result.safetyBackup)));

  const settings = await (await apiFetch(baseUrl, "/api/settings")).json();
  assert.equal(settings.settings.language, "es");
  assert.equal(settings.settings.defaultPreset, "immersive");
});

test("diagnóstico redige caminhos e chaves e informa a criptografia", async (t) => {
  const { gateway, baseUrl } = await startGateway({}, { env: {} });
  t.after(() => gateway.close());

  await apiFetch(baseUrl, "/api/secrets", {
    method: "PUT",
    body: JSON.stringify({ provider: "groq", key: "gsk-diagnostico" })
  });

  const response = await apiFetch(baseUrl, "/api/diagnostics");
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.doesNotMatch(text, /gsk-diagnostico/);
  assert.equal(text.includes(os.homedir()), false);

  const data = JSON.parse(text);
  assert.equal(data.format, "orbe-diagnostics");
  assert.equal(data.app.version, GATEWAY_VERSION);
  assert.equal(data.secrets.groq, true);
  assert.equal(data.secrets.encryption.backend, "plaintext");
  assert.equal(data.settings.ageNoticeCurrentVersion, 1);
  assert.ok(data.gateway.dataDir.startsWith("~") || data.gateway.dataDir.includes("%USERPROFILE%"));
  assert.equal(data.performance.summary.count, 0);
  assert.ok(data.performance.hardware.cpuCount >= 1);
  assert.equal(data.storage.memoryTurns, 0);
});

test("exportação de diagnóstico baixa o mesmo relatório redigido", async (t) => {
  const { gateway, baseUrl } = await startGateway({}, { env: {} });
  t.after(() => gateway.close());

  await apiFetch(baseUrl, "/api/secrets", {
    method: "PUT",
    body: JSON.stringify({ provider: "groq", key: "gsk-export-diagnostico" })
  });

  const response = await apiFetch(baseUrl, "/api/diagnostics/export");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-disposition"), /attachment; filename="orbe-studio-diagnostics-/);
  assert.match(response.headers.get("content-type"), /application\/json/);
  const text = await response.text();
  assert.doesNotMatch(text, /gsk-export-diagnostico/);
  assert.equal(text.includes(os.homedir()), false);
  const data = JSON.parse(text);
  assert.equal(data.format, "orbe-diagnostics");
  assert.equal(data.app.version, GATEWAY_VERSION);
  assert.equal(data.secrets.groq, true);

  const post = await apiFetch(baseUrl, "/api/diagnostics/export", { method: "POST" });
  assert.equal(post.status, 405);
});

test("exportação de catálogo inclui biblioteca, Orbe Tools e metadados sem capas", async (t) => {
  const { gateway, baseUrl } = await startGateway({}, { env: {} });
  t.after(() => gateway.close());

  const created = await apiFetch(baseUrl, "/api/packs", {
    method: "POST",
    body: JSON.stringify(minimalPack())
  });
  assert.equal(created.status, 201);

  const response = await apiFetch(baseUrl, "/api/catalog/export");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-disposition"), /attachment; filename="orbe-studio-catalog-/);
  const text = await response.text();
  assert.equal(text.includes(os.homedir()), false);
  assert.doesNotMatch(text, /gsk-|secrets\.json/i);
  assert.doesNotMatch(text, /data:image\//);
  const data = JSON.parse(text);
  assert.equal(data.format, "orbe-catalog");
  assert.equal(data.schemaVersion, 1);
  assert.equal(data.app.version, GATEWAY_VERSION);
  assert.equal(data.library.format, "orbe-library");
  assert.ok(data.library.models.length >= 8);
  assert.ok(data.library.presets.length >= 4);
  assert.equal(data.tools.format, "orbe-tools");
  assert.ok(Array.isArray(data.tools.packs));
  assert.equal(data.installedPacks.length, 1);
  assert.equal(data.installedPacks[0].id, "luna");
  assert.equal(data.installedPacks[0].hasCover, false);
  assert.equal(Object.hasOwn(data.installedPacks[0], "cover"), false);

  const post = await apiFetch(baseUrl, "/api/catalog/export", { method: "POST" });
  assert.equal(post.status, 405);
});

test("aviso 18+ registra versão, data e pode ser revogado", async (t) => {
  const { gateway, baseUrl } = await startGateway({}, { env: {} });
  t.after(() => gateway.close());

  const initial = await (await apiFetch(baseUrl, "/api/settings")).json();
  assert.equal(initial.settings.ageNoticeAccepted, false);
  assert.equal(initial.settings.ageNoticeVersion, 0);
  assert.equal(initial.settings.ageNoticeAcceptedAt, null);

  const accepted = await apiFetch(baseUrl, "/api/settings", {
    method: "PUT",
    body: JSON.stringify({ ageNoticeAccepted: true })
  });
  const acceptedSettings = (await accepted.json()).settings;
  assert.equal(acceptedSettings.ageNoticeAccepted, true);
  assert.equal(acceptedSettings.ageNoticeVersion, 1);
  assert.ok(acceptedSettings.ageNoticeAcceptedAt > 0);

  const revoked = await apiFetch(baseUrl, "/api/settings", {
    method: "PUT",
    body: JSON.stringify({ ageNoticeAccepted: false })
  });
  const revokedSettings = (await revoked.json()).settings;
  assert.equal(revokedSettings.ageNoticeAccepted, false);
  assert.equal(revokedSettings.ageNoticeVersion, 0);
  assert.equal(revokedSettings.ageNoticeAcceptedAt, null);
});

test("foldHistory resume falas antigas e respeita o limite", () => {
  const history = Array.from({ length: 20 }, (_, index) => ({
    role: index % 2 === 0 ? "user" : "assistant",
    content: `linha ${index}`
  }));
  const result = foldHistory(history, null, { profileName: "Jenny", keep: 10 });
  assert.equal(result.folded, 10);
  assert.equal(result.history.length, 10);
  assert.equal(result.memory.turns, 10);
  assert.match(result.memory.summary, /linha 0/);
  assert.match(result.memory.summary, /Jenny: linha 1/);
  assert.ok(result.memory.summary.length <= MEMORY_MAX_CHARS);
});

test("ProfileStore resume a conversa antiga e limpa a memória junto do histórico", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jennyai-memory-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const store = new ProfileStore(dir, silentLog);
  const agent = store.agentForTest("jenny");
  for (let turn = 1; turn <= 30; turn += 1) {
    store.remember(agent, "user", `Você: fala ${turn}`);
    store.remember(agent, "assistant", `resposta ${turn}`);
  }

  const profile = store.get("jenny");
  assert.ok(profile.historyCount <= 24);
  assert.ok(profile.memory.turns > 0);
  assert.match(profile.memory.summary, /fala 1/);
  assert.ok(profile.memory.summary.length <= MEMORY_MAX_CHARS);
  assert.equal(agent.memory, profile.memory.summary);

  const testAgent = store.agentForTest("jenny");
  assert.equal(testAgent.memory, profile.memory.summary);

  store.clearHistory("jenny");
  const cleared = store.get("jenny");
  assert.equal(cleared.historyCount, 0);
  assert.equal(cleared.memory.turns, 0);
  assert.equal(cleared.memory.summary, "");
});

test("API usa a memória resumida, expõe a rota e mede a resposta", async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "jennyai-memory-api-"));
  const profiles = new ProfileStore(dataDir, silentLog);
  const seeded = profiles.agentForTest("jenny");
  for (let turn = 1; turn <= 30; turn += 1) {
    profiles.remember(seeded, "user", `Você: memória ${turn}`);
    profiles.remember(seeded, "assistant", `lembro de ${turn}`);
  }

  let capturedMemory = null;
  const llm = {
    generate: async ({ agent }) => {
      capturedMemory = agent.memory;
      return { message: "Resposta curta", command: [] };
    }
  };
  const { gateway, baseUrl } = await startGateway({}, { dataDir, llm, env: {} });
  t.after(async () => {
    await gateway.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  const chat = await apiFetch(baseUrl, "/api/test-chat", {
    method: "POST",
    body: JSON.stringify({ profileId: "jenny", message: "Mensagem de teste" })
  });
  assert.equal(chat.status, 200);
  assert.match(capturedMemory, /memória 1/);

  const memory = await (await apiFetch(baseUrl, "/api/profiles/jenny/memory")).json();
  assert.ok(memory.memory.turns > 0);
  assert.match(memory.memory.summary, /memória 1/);

  const metrics = await (await apiFetch(baseUrl, "/api/metrics")).json();
  assert.equal(metrics.format, "orbe-metrics");
  assert.equal(metrics.summary.count, 1);
  assert.equal(metrics.samples[0].source, "test");
  assert.equal(metrics.samples[0].profileId, "jenny");
  assert.doesNotMatch(JSON.stringify(metrics), /Mensagem de teste|Resposta curta/);
  assert.ok(["economical", "balanced", "immersive"].includes(metrics.recommendation.preset));

  const clearedMetrics = await apiFetch(baseUrl, "/api/metrics", { method: "DELETE" });
  assert.equal(clearedMetrics.status, 200);
  assert.equal((await (await apiFetch(baseUrl, "/api/metrics")).json()).summary.count, 0);

  const clearedMemory = await apiFetch(baseUrl, "/api/profiles/jenny/memory", { method: "DELETE" });
  assert.equal(clearedMemory.status, 200);
  const after = await (await apiFetch(baseUrl, "/api/profiles/jenny/memory")).json();
  assert.equal(after.memory.summary, "");
  assert.equal(after.memory.turns, 0);
});

test("MetricsStore calcula percentis, velocidade e recomendação sem guardar texto", () => {
  const store = new MetricsStore({ now: () => 1000 });
  store.record({
    mode: "ollama",
    model: "qwen2.5:3b",
    profileId: "jenny",
    source: "game",
    elapsedMs: 1000,
    stats: { promptTokens: 10, outputTokens: 20, evalMs: 500 },
    text: "segredo da conversa"
  });
  store.record({
    mode: "ollama",
    model: "qwen2.5:3b",
    profileId: "jenny",
    source: "test",
    elapsedMs: 3000,
    stats: { promptTokens: 10, outputTokens: 30, evalMs: 1000 }
  });

  const summary = store.summary();
  assert.equal(summary.count, 2);
  assert.equal(summary.avgMs, 2000);
  assert.equal(summary.p50Ms, 1000);
  assert.equal(summary.p95Ms, 3000);
  assert.equal(summary.avgTokensPerSecond, 33.3);
  assert.doesNotMatch(JSON.stringify(store.list()), /segredo da conversa/);

  assert.equal(
    store.recommendation({ totalMemoryMb: 4000, cpuCount: 4 }).preset,
    "economical"
  );

  store.record({
    mode: "ollama",
    model: "qwen2.5:3b",
    profileId: "jenny",
    source: "test",
    elapsedMs: 20000,
    stats: { outputTokens: 30, evalMs: 20000 }
  });
  assert.equal(
    store.recommendation({ totalMemoryMb: 16000, cpuCount: 8 }).reason,
    "slow_responses"
  );

  store.clear();
  store.record({
    mode: "ollama",
    model: "qwen2.5:3b",
    elapsedMs: 1000,
    stats: { outputTokens: 20, evalMs: 1000 }
  });
  store.record({
    mode: "ollama",
    model: "qwen2.5:3b",
    elapsedMs: 1200,
    stats: { outputTokens: 22, evalMs: 1000 }
  });
  store.record({
    mode: "ollama",
    model: "qwen2.5:3b",
    elapsedMs: 1100,
    stats: { outputTokens: 21, evalMs: 1000 }
  });
  assert.equal(
    store.recommendation({ totalMemoryMb: 16000, cpuCount: 8 }).preset,
    "immersive"
  );
  store.clear();
  assert.equal(store.summary().count, 0);
});


test("status registra a última chamada do addon", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const before = await (await apiFetch(baseUrl, "/api/status")).json();
  assert.equal(before.client.lastSeenAt, null);
  assert.equal(before.client.requests, 0);

  const spawn = await postJson(
    `${baseUrl}/v1/npc/games/minecraft/npcs/spawn`,
    {
      name: "Jenny",
      short_name: "Jenny",
      character_description: "Uma companheira de aventuras.",
      system_prompt: "Responda em português.",
      commands: []
    },
    { "user-agent": "JennyAI/2.2.2" }
  );
  assert.equal(spawn.status, 200);

  const after = await (await apiFetch(baseUrl, "/api/status")).json();
  assert.ok(after.client.lastSeenAt > 0);
  assert.equal(after.client.lastRoute, "spawn");
  assert.equal(after.client.lastGame, "minecraft");
  assert.equal(after.client.lastUserAgent, "JennyAI/2.2.2");
  assert.equal(after.client.requests, 1);
});

test("teste de conexão confirma o modo de teste e o cliente", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  const response = await apiFetch(baseUrl, "/api/connection/test", {
    method: "POST",
    body: "{}"
  });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.ok, true);
  assert.equal(payload.mode, "mock");
  assert.equal(payload.provider, "mock");
  assert.equal(payload.modelInstalled, true);
  assert.ok(payload.client);
});

test("verificação de atualização lê a versão do release", async (t) => {
  const release = {
    tag_name: "v2.3.0",
    name: "Jenny AI 2.3.0 com Orbe Studio 1.1.1",
    html_url: "https://example.test/release",
    body: "Notas da versão.",
    published_at: "2026-01-01T00:00:00Z"
  };
  const updateCheckUrl = `data:application/json,${encodeURIComponent(JSON.stringify(release))}`;
  const { gateway, baseUrl } = await startGateway({}, { updateCheckUrl });
  t.after(() => gateway.close());

  const payload = await (await apiFetch(baseUrl, "/api/update-check")).json();
  assert.equal(payload.ok, true);
  assert.equal(payload.currentVersion, GATEWAY_VERSION);
  assert.equal(payload.latest.appVersion, "1.1.1");
  assert.equal(payload.latest.tag, "v2.3.0");
  assert.equal(payload.updateAvailable, true);
});

test("verificação de atualização não anuncia a mesma versão", async (t) => {
  const release = {
    tag_name: "v2.2.2",
    name: `Jenny AI 2.2.2 com Orbe Studio ${GATEWAY_VERSION}`,
    html_url: "https://example.test/release",
    body: ""
  };
  const updateCheckUrl = `data:application/json,${encodeURIComponent(JSON.stringify(release))}`;
  const { gateway, baseUrl } = await startGateway({}, { updateCheckUrl });
  t.after(() => gateway.close());

  const payload = await (await apiFetch(baseUrl, "/api/update-check")).json();
  assert.equal(payload.ok, true);
  assert.equal(payload.updateAvailable, false);
});

test("pacote de suporte inclui cliente, logs e diagnóstico sem duplicar logs", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/spawn`, {
    name: "Jenny",
    short_name: "Jenny",
    character_description: "Uma companheira de aventuras.",
    system_prompt: "Responda em português.",
    commands: []
  });

  const response = await apiFetch(baseUrl, "/api/support");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /application\/json/);
  assert.match(response.headers.get("content-disposition"), /orbe-studio-support-.*\.json/);
  const payload = await response.json();
  assert.equal(payload.format, "orbe-support");
  assert.equal(payload.app.version, GATEWAY_VERSION);
  assert.equal(payload.client.lastRoute, "spawn");
  assert.ok(payload.logs.length >= 1);
  assert.equal(payload.diagnostics.logs, undefined);
  assert.ok(!JSON.stringify(payload).toLowerCase().includes("api key"));
});

test("API de logs respeita o limite e informa o total", async (t) => {
  const { gateway, baseUrl } = await startGateway();
  t.after(() => gateway.close());

  for (let index = 0; index < 4; index += 1) {
    await postJson(`${baseUrl}/v1/npc/games/minecraft/npcs/spawn`, {
      name: `Jenny ${index}`,
      short_name: `Jenny${index}`,
      character_description: "Uma companheira de aventuras.",
      system_prompt: "Responda em português.",
      commands: []
    });
  }

  const limited = await (await apiFetch(baseUrl, "/api/logs?limit=2")).json();
  assert.equal(limited.logs.length, 2);
  assert.ok(limited.total >= 4);

  const clamped = await (await apiFetch(baseUrl, "/api/logs?limit=9999")).json();
  assert.equal(clamped.logs.length, clamped.total);
  assert.ok(clamped.logs.length <= 500);
});

test("prévia de backup lista as seções sem alterar os dados", async (t) => {
  const { gateway, baseUrl } = await startGateway({}, { env: {} });
  t.after(() => gateway.close());

  const backup = createBackup({
    appVersion: GATEWAY_VERSION,
    profiles: {
      version: 1,
      settings: { language: "es", defaultPreset: "immersive" },
      profiles: {
        jenny: {
          id: "jenny",
          name: "Jenny",
          history: [{ role: "user", content: "oi", at: 1 }]
        },
        mika: { id: "mika", name: "Mika", history: [] }
      }
    },
    packs: [minimalPack()],
    now: 0
  });

  await apiFetch(baseUrl, "/api/settings", {
    method: "PUT",
    body: JSON.stringify({ language: "en", defaultPreset: "balanced" })
  });

  const response = await apiFetch(baseUrl, "/api/backup/preview", {
    method: "POST",
    body: JSON.stringify({ backup })
  });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.ok, true);
  assert.equal(payload.preview.profiles, 2);
  assert.equal(payload.preview.history, 1);
  assert.equal(payload.preview.packs, 1);
  assert.equal(payload.preview.hasSettings, true);
  assert.deepEqual(
    payload.preview.profileList.map((profile) => profile.id).sort(),
    ["jenny", "mika"]
  );
  assert.equal(payload.preview.packList[0].id, "luna");

  const settings = await (await apiFetch(baseUrl, "/api/settings")).json();
  assert.equal(settings.settings.language, "en");
  assert.equal(settings.settings.defaultPreset, "balanced");

  const invalid = await apiFetch(baseUrl, "/api/backup/preview", {
    method: "POST",
    body: JSON.stringify({ backup: { format: "outro" } })
  });
  assert.equal(invalid.status, 400);
});

test("prévia e restauração por nome usam só o backup automático", async (t) => {
  const { gateway, baseUrl } = await startGateway({}, { env: {} });
  t.after(() => gateway.close());

  await apiFetch(baseUrl, "/api/settings", {
    method: "PUT",
    body: JSON.stringify({ language: "es", defaultPreset: "immersive", autoBackupEnabled: true })
  });
  const created = await (await apiFetch(baseUrl, "/api/backup/auto", { method: "POST", body: "{}" })).json();
  assert.equal(created.created, true);
  const name = created.file;
  assert.match(name, /^auto-backup-/);

  await apiFetch(baseUrl, "/api/settings", {
    method: "PUT",
    body: JSON.stringify({ language: "en", defaultPreset: "balanced" })
  });

  const preview = await apiFetch(baseUrl, "/api/backup/preview", {
    method: "POST",
    body: JSON.stringify({ name })
  });
  assert.equal(preview.status, 200);
  const previewPayload = await preview.json();
  assert.equal(previewPayload.name, name);
  assert.equal(previewPayload.preview.hasSettings, true);

  const restored = await apiFetch(baseUrl, "/api/restore", {
    method: "POST",
    body: JSON.stringify({
      name,
      sections: { profiles: false, history: false, settings: true, packs: false }
    })
  });
  assert.equal(restored.status, 200);
  const restoredPayload = await restored.json();
  assert.deepEqual(restoredPayload.sections, {
    profiles: false,
    history: false,
    settings: true,
    packs: false
  });
  assert.equal(restoredPayload.packsRestored, false);
  assert.match(restoredPayload.safetyBackup, /^pre-restore-/);

  const settings = await (await apiFetch(baseUrl, "/api/settings")).json();
  assert.equal(settings.settings.language, "es");
  assert.equal(settings.settings.defaultPreset, "immersive");

  const traversal = await apiFetch(baseUrl, "/api/backup/preview", {
    method: "POST",
    body: JSON.stringify({ name: "../profiles.json" })
  });
  assert.equal(traversal.status, 400);
});

test("restauração seletiva mantém as seções não escolhidas", async (t) => {
  const { gateway, baseUrl } = await startGateway({}, { env: {} });
  t.after(() => gateway.close());

  const backup = createBackup({
    appVersion: GATEWAY_VERSION,
    profiles: {
      version: 1,
      settings: { language: "es", defaultPreset: "immersive" },
      profiles: {
        jenny: {
          id: "jenny",
          name: "Jenny",
          model: "qwen2.5:3b",
          preset: "immersive",
          history: [
            { role: "user", content: "oi", at: 1 },
            { role: "assistant", content: "olá", at: 2 }
          ]
        },
        mika: {
          id: "mika",
          name: "Mika",
          model: "qwen2.5:1.5b",
          preset: "economical",
          history: [{ role: "user", content: "oi mika", at: 3 }]
        }
      }
    },
    packs: [minimalPack()],
    now: 0
  });

  await apiFetch(baseUrl, "/api/settings", {
    method: "PUT",
    body: JSON.stringify({ language: "en", defaultPreset: "balanced" })
  });
  await apiFetch(baseUrl, "/api/profiles/jenny", {
    method: "PUT",
    body: JSON.stringify({ model: "modelo-atual", preset: "balanced" })
  });

  let response = await apiFetch(baseUrl, "/api/restore", {
    method: "POST",
    body: JSON.stringify({ backup, sections: { settings: true } })
  });
  assert.equal(response.status, 200);
  let settings = await (await apiFetch(baseUrl, "/api/settings")).json();
  assert.equal(settings.settings.language, "es");
  let jenny = await (await apiFetch(baseUrl, "/api/profiles/jenny")).json();
  assert.equal(jenny.model, "modelo-atual");
  assert.equal(jenny.historyCount, 0);
  let packs = await (await apiFetch(baseUrl, "/api/packs")).json();
  assert.equal(packs.packs.length, 0);

  response = await apiFetch(baseUrl, "/api/restore", {
    method: "POST",
    body: JSON.stringify({ backup, sections: { profiles: true } })
  });
  assert.equal(response.status, 200);
  jenny = await (await apiFetch(baseUrl, "/api/profiles/jenny")).json();
  assert.equal(jenny.model, "qwen2.5:3b");
  assert.equal(jenny.historyCount, 0);
  settings = await (await apiFetch(baseUrl, "/api/settings")).json();
  assert.equal(settings.settings.language, "es");

  await apiFetch(baseUrl, "/api/profiles/jenny", {
    method: "PUT",
    body: JSON.stringify({ model: "modelo-atual" })
  });
  response = await apiFetch(baseUrl, "/api/restore", {
    method: "POST",
    body: JSON.stringify({ backup, sections: { history: true } })
  });
  assert.equal(response.status, 200);
  jenny = await (await apiFetch(baseUrl, "/api/profiles/jenny")).json();
  assert.equal(jenny.model, "modelo-atual");
  assert.equal(jenny.historyCount, 2);
  const history = await (await apiFetch(baseUrl, "/api/profiles/jenny/history")).json();
  assert.equal(history.messages.length, 2);
  assert.equal(history.messages[0].content, "oi");

  response = await apiFetch(baseUrl, "/api/restore", {
    method: "POST",
    body: JSON.stringify({ backup, sections: { packs: true } })
  });
  assert.equal(response.status, 200);
  packs = await (await apiFetch(baseUrl, "/api/packs")).json();
  assert.equal(packs.packs.length, 1);
  assert.equal(packs.packs[0].id, "luna");
  jenny = await (await apiFetch(baseUrl, "/api/profiles/jenny")).json();
  assert.equal(jenny.model, "modelo-atual");

  const none = await apiFetch(baseUrl, "/api/restore", {
    method: "POST",
    body: JSON.stringify({
      backup,
      sections: { profiles: false, history: false, settings: false, packs: false }
    })
  });
  assert.equal(none.status, 400);
});

test("merge de restauração respeita as seções escolhidas", () => {
  const current = {
    version: 1,
    settings: { language: "en" },
    profiles: {
      jenny: {
        id: "jenny",
        name: "Jenny",
        history: [{ role: "user", content: "atual", at: 1 }]
      }
    }
  };
  const incoming = {
    settings: { language: "es" },
    profiles: {
      jenny: {
        id: "jenny",
        name: "Jenny",
        history: [{ role: "user", content: "backup", at: 2 }]
      },
      mika: { id: "mika", name: "Mika", history: [] }
    }
  };

  assert.deepEqual(normalizeRestoreSections(undefined), {
    profiles: true,
    history: true,
    settings: true,
    packs: true
  });
  assert.deepEqual(normalizeRestoreSections({ history: true }), {
    profiles: false,
    history: true,
    settings: false,
    packs: false
  });
  assert.equal(hasRestoreSections({}), false);

  const profilesOnly = mergeBackupForRestore(current, incoming, { profiles: true });
  assert.equal(profilesOnly.state.settings.language, "en");
  assert.equal(profilesOnly.state.profiles.jenny.history[0].content, "atual");
  assert.equal(profilesOnly.state.profiles.mika.history.length, 0);

  const historyOnly = mergeBackupForRestore(current, incoming, { history: true });
  assert.equal(historyOnly.state.profiles.jenny.history[0].content, "backup");
  assert.equal(historyOnly.state.profiles.jenny.name, "Jenny");
  assert.equal(historyOnly.state.profiles.mika, undefined);
  assert.ok(historyOnly.warnings.length >= 1);

  const summary = summarizeBackup(createBackup({ profiles: current, packs: [], now: 0 }));
  assert.equal(summary.profiles, 1);
  assert.equal(summary.history, 1);
});
