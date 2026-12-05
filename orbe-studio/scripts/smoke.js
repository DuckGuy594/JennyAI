/**
 * Teste de fumaça contra um gateway já rodando.
 * Uso: node scripts/smoke.js
 * Variáveis: GATEWAY_URL (padrão http://127.0.0.1:4316)
 */
const base = (process.env.GATEWAY_URL ?? "http://127.0.0.1:4316").replace(/\/$/, "");
const game = "smoke-test";
const timeoutMs = Number(process.env.SMOKE_TIMEOUT_MS) || 15000;

function post(path, body, headers = {}) {
  return fetch(`${base}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

function fail(message) {
  console.error(`[smoke] FALHOU: ${message}`);
  process.exit(1);
}

function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function readLine(reader) {
  const decoder = new TextDecoder();
  let buffer = "";
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const { done, value } = await withTimeout(
      reader.read(),
      deadline - Date.now(),
      "timeout esperando resposta no stream"
    );
    if (done) throw new Error("o stream terminou antes da resposta");
    buffer += decoder.decode(value, { stream: true });
    const index = buffer.indexOf("\n");
    if (index < 0) continue;
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (line) return JSON.parse(line);
  }
  throw new Error("timeout esperando resposta no stream");
}

const health = await fetch(`${base}/health`);
if (!health.ok) fail(`health respondeu HTTP ${health.status}`);
const status = await health.json();
console.log(`[smoke] gateway ${status.version}, LLM ${status.llm}`);

const spawn = await post(`/v1/npc/games/${game}/npcs/spawn`, {
  name: "Jenny",
  short_name: "Jenny",
  character_description: "Uma companheira de aventuras.",
  system_prompt: "Responda em português.",
  commands: []
});
if (!spawn.ok) fail(`spawn respondeu HTTP ${spawn.status}`);
const { npc_id: npcId } = await spawn.json();
console.log(`[smoke] NPC criado: ${npcId}`);

const controller = new AbortController();
const stream = await fetch(`${base}/v1/npc/games/${game}/npcs/responses`, {
  signal: controller.signal
});
if (!stream.ok) fail(`stream respondeu HTTP ${stream.status}`);
const reader = stream.body.getReader();

const chat = await post(`/v1/npc/games/${game}/npcs/${npcId}/chat`, {
  sender_name: "Alex",
  sender_message: "Oi, Jenny!",
  game_state_info: "Teste de fumaça do gateway local."
});
if (!chat.ok) fail(`chat respondeu HTTP ${chat.status}`);

const line = await readLine(reader);
controller.abort();

if (line.npc_id !== npcId) fail(`npc_id inesperado: ${line.npc_id}`);
if (!line.message) fail("resposta sem message");
console.log(`[smoke] resposta: ${line.message}`);
console.log(`[smoke] comandos: ${JSON.stringify(line.command)}`);

await post(`/v1/npc/games/${game}/npcs/${npcId}/kill`, undefined);
console.log("[smoke] OK");
