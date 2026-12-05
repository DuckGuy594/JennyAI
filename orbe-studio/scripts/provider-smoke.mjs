#!/usr/bin/env node
/*
 * Teste real dos provedores de nuvem e do Ollama, com as SUAS chaves.
 *
 * O Orbe Studio não inclui chaves e este script também não grava nenhuma.
 * Ele lê as variáveis de ambiente, faz uma chamada mínima de chat em cada
 * provedor escolhido e mostra apenas o resultado. Nada é salvo em disco.
 *
 * Uso:
 *   node scripts/provider-smoke.mjs --all
 *   node scripts/provider-smoke.mjs --provider openrouter --provider groq
 *   node scripts/provider-smoke.mjs --provider gemini
 *   node scripts/provider-smoke.mjs --ollama
 *   node scripts/provider-smoke.mjs --provider custom --url https://... --model ...
 *
 * Variáveis aceitas: OPENAI_API_KEY, OPENROUTER_API_KEY, GROQ_API_KEY,
 * DEEPSEEK_API_KEY, XAI_API_KEY, NVIDIA_API_KEY, GEMINI_API_KEY e
 * CUSTOM_API_KEY. Para o Ollama não é preciso chave.
 */

import { CLOUD_PRESETS, PROVIDER_ENV_KEYS } from "../app/ui/providers.js";

const DEFAULT_TIMEOUT_MS = 30000;
const OLLAMA_URL = process.env.OLLAMA_URL || "http://127.0.0.1:11434";

const args = process.argv.slice(2);

function usage() {
  console.log(`Orbe Studio — teste de provedores

Uso:
  node scripts/provider-smoke.mjs [opções]

Opções:
  --provider <id>   Testa um provedor (pode repetir ou separar por vírgula).
                    IDs: ${CLOUD_PRESETS.map((preset) => preset.id).join(", ")}, gemini, ollama
  --all             Testa todos os provedores que têm chave no ambiente.
  --ollama          Testa o Ollama local (sem chave).
  --url <url>       Endereço para o provedor "custom" (ou sobrescreve o preset).
  --model <nome>    Modelo para o provedor "custom" (ou sobrescreve o preset).
  --key <chave>     Chave para "custom"; prefira CUSTOM_API_KEY.
  --timeout <ms>    Tempo limite por chamada (padrão: ${DEFAULT_TIMEOUT_MS}).
  --json            Saída em JSON (sem chaves).
  --help            Mostra esta ajuda.

Sem --provider/--all/--ollama, testa os provedores de nuvem cuja chave
estiver definida no ambiente. Código de saída: 0 = tudo passou, 1 = falha,
2 = nada para testar ou uso inválido.`);
}

function failUsage(message) {
  console.error(`[provider-smoke] ${message}`);
  console.error("Use --help para ver as opções.");
  process.exit(2);
}

const selected = [];
const overrides = { url: "", model: "", key: "" };
let all = false;
let ollama = false;
let json = false;
let timeoutMs = DEFAULT_TIMEOUT_MS;

for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === "--help" || arg === "-h") {
    usage();
    process.exit(0);
  } else if (arg === "--all") {
    all = true;
  } else if (arg === "--ollama") {
    ollama = true;
  } else if (arg === "--json") {
    json = true;
  } else if (arg === "--provider") {
    const value = args[++index];
    if (!value) failUsage("--provider precisa de um valor.");
    selected.push(...value.split(",").map((item) => item.trim()).filter(Boolean));
  } else if (arg === "--url") {
    overrides.url = args[++index] ?? "";
  } else if (arg === "--model") {
    overrides.model = args[++index] ?? "";
  } else if (arg === "--key") {
    overrides.key = args[++index] ?? "";
  } else if (arg === "--timeout") {
    timeoutMs = Number(args[++index]);
    if (!Number.isFinite(timeoutMs) || timeoutMs < 1000) failUsage("--timeout inválido.");
  } else {
    failUsage(`opção desconhecida: ${arg}`);
  }
}

function presetFor(id) {
  return CLOUD_PRESETS.find((preset) => preset.id === id);
}

function envKeyFor(id) {
  const name = PROVIDER_ENV_KEYS[id];
  return name ? String(process.env[name] ?? "").trim() : "";
}

function keyFor(id) {
  if (id === "custom" && overrides.key) return overrides.key.trim();
  return envKeyFor(id);
}

function redact(text) {
  return String(text ?? "")
    .replace(/\b(sk-[A-Za-z0-9_-]{6,})/g, "sk-***")
    .replace(/\b(AIza[A-Za-z0-9_-]{6,})/g, "AIza***")
    .replace(/\b(gsk_[A-Za-z0-9_-]{6,})/g, "gsk_***")
    .replace(/\b(nvapi-[A-Za-z0-9_-]{6,})/g, "nvapi-***")
    .slice(0, 240);
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(timeoutMs)
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // Alguns erros vêm em HTML/texto; a mensagem abaixo usa o texto cru.
  }
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${redact(data?.error?.message ?? data?.message ?? text)}`);
  }
  return data;
}

function snippet(value) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text.length > 80 ? `${text.slice(0, 77)}...` : text;
}

async function testOpenAiCompatible(id, startedAt) {
  const preset = presetFor(id);
  const url = (overrides.url || preset?.url || "").replace(/\/+$/, "");
  const model = overrides.model || preset?.model || "";
  const key = keyFor(id);
  if (!url) throw new Error("endereço ausente; use --url.");
  if (!model) throw new Error("modelo ausente; use --model.");

  const headers = { "content-type": "application/json" };
  if (key) headers.authorization = `Bearer ${key}`;

  let modelCount = null;
  try {
    const models = await requestJson(`${url}/models`, { headers });
    modelCount = Array.isArray(models?.data) ? models.data.length : null;
  } catch {
    // A lista de modelos é opcional; o chat abaixo é o teste que vale.
  }

  const data = await requestJson(`${url}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: "Reply with the single word: pong" }],
      max_tokens: 8,
      temperature: 0,
      stream: false
    })
  });
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("resposta sem choices[0].message.content");
  }
  return {
    provider: id,
    endpoint: url,
    model: data?.model ?? model,
    modelCount,
    latencyMs: Date.now() - startedAt,
    reply: snippet(content)
  };
}

async function testGemini(startedAt) {
  const base = (overrides.url || "https://generativelanguage.googleapis.com/v1beta").replace(/\/+$/, "");
  const model = overrides.model || "gemini-flash-latest";
  const key = keyFor("gemini");
  if (!key) throw new Error(`defina ${PROVIDER_ENV_KEYS.gemini}.`);

  let modelCount = null;
  try {
    const models = await requestJson(`${base}/models?key=${encodeURIComponent(key)}`);
    modelCount = Array.isArray(models?.models) ? models.models.length : null;
  } catch {
    // Opcional: alguns projetos restringem a listagem.
  }

  const endpoint = `${base}/models/${encodeURIComponent(model.replace(/^models\//i, ""))}:generateContent`;
  const data = await requestJson(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: "Reply with the single word: pong" }] }],
      generationConfig: { maxOutputTokens: 8, temperature: 0 }
    })
  });
  const content = data?.candidates?.[0]?.content?.parts?.map((part) => part?.text ?? "").join("");
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("resposta sem candidates[0].content.parts");
  }
  return {
    provider: "gemini",
    endpoint: base,
    model: data?.modelVersion ?? model,
    modelCount,
    latencyMs: Date.now() - startedAt,
    reply: snippet(content)
  };
}

async function testOllama(startedAt) {
  const base = (overrides.url || OLLAMA_URL).replace(/\/+$/, "");
  const tags = await requestJson(`${base}/api/tags`);
  const models = Array.isArray(tags?.models) ? tags.models : [];
  const model = overrides.model || models[0]?.name;
  if (!model) throw new Error("nenhum modelo instalado; rode `ollama pull qwen2.5:1.5b`.");
  const data = await requestJson(`${base}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: "Reply with the single word: pong" }],
      stream: false,
      options: { num_predict: 8, temperature: 0 }
    })
  });
  const content = data?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("resposta sem message.content");
  }
  return {
    provider: "ollama",
    endpoint: base,
    model,
    modelCount: models.length,
    latencyMs: Date.now() - startedAt,
    reply: snippet(content)
  };
}

async function run(id) {
  const startedAt = Date.now();
  try {
    const result = id === "gemini"
      ? await testGemini(startedAt)
      : id === "ollama"
        ? await testOllama(startedAt)
        : await testOpenAiCompatible(id, startedAt);
    return { ok: true, ...result };
  } catch (error) {
    return {
      ok: false,
      provider: id,
      latencyMs: Date.now() - startedAt,
      error: redact(error?.message ?? error)
    };
  }
}

const known = new Set([...CLOUD_PRESETS.map((preset) => preset.id), "gemini", "ollama"]);
for (const id of selected) {
  if (!known.has(id)) failUsage(`provedor desconhecido: ${id}`);
}

let targets = [...new Set(selected)];
if (all) {
  const withKeys = [...CLOUD_PRESETS.map((preset) => preset.id), "gemini"]
    .filter((id) => id !== "custom" && keyFor(id));
  targets = [...new Set([...targets, ...withKeys])];
}
if (ollama) targets = [...new Set([...targets, "ollama"])];
if (targets.length === 0) {
  const withKeys = [...CLOUD_PRESETS.map((preset) => preset.id), "gemini"]
    .filter((id) => id !== "custom" && keyFor(id));
  targets = withKeys;
}
if (targets.length === 0) {
  console.error("[provider-smoke] nenhuma chave encontrada no ambiente.");
  console.error("Defina, por exemplo, OPENROUTER_API_KEY, GROQ_API_KEY ou GEMINI_API_KEY,");
  console.error("ou use --ollama para testar o modelo local. Use --help para ver tudo.");
  process.exit(2);
}

const results = [];
for (const id of targets) {
  if (!json) console.log(`[provider-smoke] testando ${id}...`);
  results.push(await run(id));
}

if (json) {
  console.log(JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));
} else {
  console.log("");
  for (const result of results) {
    if (result.ok) {
      const list = result.modelCount === null ? "" : `, ${result.modelCount} modelos listados`;
      console.log(`PASS  ${result.provider.padEnd(12)} ${result.model} — ${result.latencyMs} ms${list}`);
      console.log(`      resposta: ${result.reply}`);
    } else {
      console.log(`FAIL  ${result.provider.padEnd(12)} ${result.latencyMs} ms — ${result.error}`);
    }
  }
  const passed = results.filter((result) => result.ok).length;
  console.log("");
  console.log(`${passed}/${results.length} provedor(es) passaram.`);
}

process.exit(results.every((result) => result.ok) ? 0 : 1);
