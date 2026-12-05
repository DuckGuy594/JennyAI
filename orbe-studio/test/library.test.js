import test from "node:test";
import assert from "node:assert/strict";

import {
  LIBRARY_FORMAT,
  LIBRARY_SCHEMA_VERSION,
  LIBRARY_TIERS,
  MODEL_LIBRARY,
  PRESET_LIBRARY,
  hardwareTier,
  isModelInstalled,
  libraryPayload,
  recommendationFor
} from "../src/library.js";
import { PRESETS, sanitizeOverrides } from "../src/presets.js";

test("biblioteca de modelos é SFW, única e válida", () => {
  const ids = new Set();
  const names = new Set();

  for (const model of MODEL_LIBRARY) {
    assert.equal(model.sfw, true, `modelo SFW: ${model.id}`);
    assert.ok(model.id, "id do modelo");
    assert.ok(model.name, "nome do modelo");
    assert.ok(model.family, "família do modelo");
    assert.ok(model.parameters, "parâmetros do modelo");
    assert.ok(model.minRamGb > 0, `RAM mínima de ${model.id}`);
    assert.ok(model.contextTokens >= 2048, `contexto de ${model.id}`);
    assert.ok(model.license, `licença de ${model.id}`);
    assert.ok(model.languages.length > 0, `idiomas de ${model.id}`);
    assert.ok(LIBRARY_TIERS.includes(model.tier), `faixa de ${model.id}`);
    assert.match(model.source, /^https:\/\//, `fonte de ${model.id}`);
    assert.ok(!ids.has(model.id), `id repetido: ${model.id}`);
    assert.ok(!names.has(model.name), `nome repetido: ${model.name}`);
    ids.add(model.id);
    names.add(model.name);
  }
});

test("presets da biblioteca usam presets existentes e modelos do catálogo", () => {
  const modelIds = new Set(MODEL_LIBRARY.map((model) => model.id));
  const presetIds = new Set();

  for (const preset of PRESET_LIBRARY) {
    assert.equal(preset.sfw, true, `preset SFW: ${preset.id}`);
    assert.ok(!presetIds.has(preset.id), `preset repetido: ${preset.id}`);
    assert.ok(Object.hasOwn(PRESETS, preset.base), `base válida: ${preset.id}`);
    assert.deepEqual(preset.overrides, sanitizeOverrides(preset.overrides), `overrides seguros: ${preset.id}`);
    assert.ok(preset.minRamGb > 0, `RAM mínima do preset ${preset.id}`);
    assert.ok(preset.models.length > 0, `modelos do preset ${preset.id}`);
    for (const modelId of preset.models) {
      assert.ok(modelIds.has(modelId), `modelo ${modelId} do preset ${preset.id}`);
    }
    presetIds.add(preset.id);
  }
});

test("recomendação por hardware é conservadora e determinística", () => {
  assert.equal(hardwareTier(4096), "low");
  assert.equal(hardwareTier(8192), "mid");
  assert.equal(hardwareTier(16384), "high");
  assert.equal(hardwareTier(32768), "ultra");

  assert.deepEqual(recommendationFor({ totalMemoryMb: 4096 }), {
    modelId: "qwen2.5-1.5b",
    presetId: "leve",
    reason: "low_memory",
    tier: "low",
    ramTier: "low",
    vramMb: 0
  });
  assert.equal(recommendationFor({ totalMemoryMb: 8192 }).modelId, "qwen2.5-3b");
  assert.equal(recommendationFor({ totalMemoryMb: 16384 }).modelId, "qwen2.5-7b");
  assert.equal(recommendationFor({ totalMemoryMb: 32768 }).modelId, "qwen2.5-14b");
  assert.equal(recommendationFor({ totalMemoryMb: 32768 }).presetId, "imersivo");

  assert.equal(hardwareTier(32768, 8192), "high");
  assert.equal(hardwareTier(32768, 4096), "mid");
  assert.equal(hardwareTier(8192, 12288), "mid");
  assert.deepEqual(recommendationFor({ totalMemoryMb: 32768, gpu: { vramMb: 4096 } }), {
    modelId: "qwen2.5-3b",
    presetId: "equilibrado",
    reason: "gpu_vram",
    tier: "mid",
    ramTier: "ultra",
    vramMb: 4096
  });
});

test("payload da biblioteca marca modelos instalados e comandos de download", () => {
  const payload = libraryPayload({
    hardware: { totalMemoryMb: 16384, cpuCount: 8 },
    installedModels: [{ name: "qwen2.5:7b" }, { name: "qwen2.5:7b-instruct-q4_K_M" }],
    ollama: { online: true, url: "http://127.0.0.1:11434" }
  });

  assert.equal(payload.format, LIBRARY_FORMAT);
  assert.equal(payload.schemaVersion, LIBRARY_SCHEMA_VERSION);
  assert.equal(payload.sfw, true);
  assert.equal(payload.models.length, MODEL_LIBRARY.length);
  assert.equal(payload.presets.length, PRESET_LIBRARY.length);
  assert.equal(payload.recommendation.modelId, "qwen2.5-7b");
  assert.equal(payload.recommendation.presetId, "equilibrado");
  assert.equal(payload.hardware.ramTier, "high");
  assert.equal(payload.hardware.vramMb, 0);

  const qwen = payload.models.find((model) => model.name === "qwen2.5:7b");
  assert.equal(qwen.installed, true);
  assert.equal(qwen.pullCommand, "ollama pull qwen2.5:7b");
  assert.equal(payload.models.find((model) => model.name === "qwen2.5:3b").installed, false);
  assert.equal(payload.presets.find((preset) => preset.id === "leve").models.length, 3);
  assert.ok(payload.presets.every((preset) => preset.sfw === true));
});

test("modelo é reconhecido por tag exata, latest ou variação de quantização", () => {
  assert.equal(isModelInstalled("qwen2.5:7b", ["qwen2.5:7b"]), true);
  assert.equal(isModelInstalled("qwen2.5:7b", ["qwen2.5:7b:latest"]), true);
  assert.equal(isModelInstalled("qwen2.5:7b", ["qwen2.5:7b-instruct-q4_K_M"]), true);
  assert.equal(isModelInstalled("qwen2.5:7b", ["qwen2.5:3b"]), false);
  assert.equal(isModelInstalled("nemotron-mini", ["nemotron-mini:latest"]), true);
});
