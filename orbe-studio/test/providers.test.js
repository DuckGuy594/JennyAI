import test from "node:test";
import assert from "node:assert/strict";

import {
  CLOUD_PRESETS,
  GEMINI_FREE_MODELS,
  cloudPresetById,
  freeModelsFor,
  matchCloudPreset,
  normalizeProviderUrl
} from "../app/ui/providers.js";

test("atalhos de nuvem incluem os provedores esperados", () => {
  const ids = CLOUD_PRESETS.map((preset) => preset.id);
  assert.deepEqual(ids, [
    "openai",
    "openrouter",
    "groq",
    "deepseek",
    "xai",
    "nvidia",
    "custom"
  ]);
  assert.equal(new Set(ids).size, ids.length);

  for (const preset of CLOUD_PRESETS) {
    if (preset.id === "custom") {
      assert.equal(preset.url, "");
      assert.equal(preset.model, "");
      assert.equal(preset.free, false);
      continue;
    }
    assert.match(preset.url, /^https:\/\//, `URL de ${preset.id}`);
    assert.ok(preset.model, `modelo de ${preset.id}`);
    assert.match(preset.keyUrl, /^https:\/\//, `chave de ${preset.id}`);
    if (preset.free) {
      assert.ok(preset.freeModels.length > 0, `modelos gratuitos de ${preset.id}`);
      assert.ok(preset.freeModels.some((model) => model.id === preset.model), `modelo padrão gratuito de ${preset.id}`);
    }
  }
});

test("atalhos gratuitos usam modelos da camada gratuita", () => {
  assert.equal(cloudPresetById("openrouter").model, "openrouter/free");
  assert.equal(cloudPresetById("groq").model, "openai/gpt-oss-120b");
  assert.equal(cloudPresetById("openrouter").free, true);
  assert.equal(cloudPresetById("groq").free, true);
  assert.ok(GEMINI_FREE_MODELS.some((model) => model.id === "gemini-flash-latest"));
  assert.deepEqual(freeModelsFor("gemini"), GEMINI_FREE_MODELS);
  assert.ok(freeModelsFor("openrouter").every((model) => model.id.endsWith(":free") || model.id === "openrouter/free"));
  assert.deepEqual(freeModelsFor("openai"), []);
});

test("atalho é identificado pelo endereço salvo", () => {
  assert.equal(matchCloudPreset("https://api.openai.com/v1"), "openai");
  assert.equal(matchCloudPreset("https://api.groq.com/openai/v1/"), "groq");
  assert.equal(matchCloudPreset("https://api.deepseek.com/v1"), "deepseek");
  assert.equal(matchCloudPreset("https://api.x.ai/v1"), "xai");
  assert.equal(matchCloudPreset("https://integrate.api.nvidia.com/v1"), "nvidia");
  assert.equal(matchCloudPreset("https://exemplo.local/v1"), "custom");
  assert.equal(matchCloudPreset(""), "custom");
});

test("normalização de endereço ignora espaços, caixa e barra final", () => {
  assert.equal(
    normalizeProviderUrl("  HTTPS://API.GROQ.COM/OPENAI/V1/  "),
    "https://api.groq.com/openai/v1"
  );
  assert.equal(cloudPresetById("deepseek").model, "deepseek-chat");
  assert.equal(cloudPresetById("inexistente").id, "custom");
});
