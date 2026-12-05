import test from "node:test";
import assert from "node:assert/strict";

import {
  combineSignals,
  createVisibleExtractor,
  partialJsonMessage,
  parseJsonLine,
  readLines,
  readSse
} from "../src/streaming.js";

test("partialJsonMessage lê o texto mesmo com o JSON incompleto", () => {
  assert.equal(partialJsonMessage('{"mess'), "");
  assert.equal(partialJsonMessage('{"message":"Oi!'), "Oi!");
  assert.equal(partialJsonMessage('{"message":"Oi! Tudo bem?","command":[]}'), "Oi! Tudo bem?");
  assert.equal(partialJsonMessage('{"command":[],"message":"Depois"}'), "Depois");
  assert.equal(partialJsonMessage("texto puro"), "");
});

test("partialJsonMessage espera escapes completos sem perder o prefixo", () => {
  assert.equal(partialJsonMessage('{"message":"a\\u00'), "a");
  assert.equal(partialJsonMessage('{"message":"a\\u00e9"}'), "aé");
  assert.equal(partialJsonMessage('{"message":"a \\"b\\" c"}'), 'a "b" c');
  assert.equal(partialJsonMessage('{"message":"linha\\nseguinte"}'), "linha\nseguinte");
});

test("createVisibleExtractor emite só o delta novo do campo message", () => {
  const extractor = createVisibleExtractor();
  assert.equal(extractor.push('{"mess'), "");
  assert.equal(extractor.push('age":"Oi!'), "Oi!");
  assert.equal(extractor.push(" Tudo bem?"), " Tudo bem?");
  assert.equal(extractor.push('","command":[]}'), "");
  assert.equal(extractor.visible, "Oi! Tudo bem?");
});

test("createVisibleExtractor repassa texto puro quando o modelo ignora o JSON", () => {
  const extractor = createVisibleExtractor();
  assert.equal(extractor.push("Olá"), "Olá");
  assert.equal(extractor.push(", tudo bem?"), ", tudo bem?");
  assert.equal(extractor.visible, "Olá, tudo bem?");
});

test("readSse junta data: e ignora [DONE]", async () => {
  const body = [
    'data: {"choices":[{"delta":{"content":"Oi"}}]}',
    "",
    'data: {"choices":[{"delta":{"content":"!"}}]}',
    "",
    "data: [DONE]",
    ""
  ].join("\n");
  const events = [];
  await readSse(new Response(body, { headers: { "content-type": "text/event-stream" } }), (event) => {
    events.push(event);
  });
  assert.deepEqual(events, [
    { choices: [{ delta: { content: "Oi" } }] },
    { choices: [{ delta: { content: "!" } }] }
  ]);
});

test("readLines e parseJsonLine leem NDJSON", async () => {
  const body = `${JSON.stringify({ message: { content: "a" } })}\n${JSON.stringify({ done: true })}\n`;
  const events = [];
  await readLines(new Response(body), (line) => {
    events.push(parseJsonLine(line));
  });
  assert.deepEqual(events, [{ message: { content: "a" } }, { done: true }]);
});

test("combineSignals cancela pelo sinal externo", () => {
  const controller = new AbortController();
  const signal = combineSignals(60000, controller.signal);
  assert.equal(signal.aborted, false);
  controller.abort();
  assert.equal(signal.aborted, true);
});
