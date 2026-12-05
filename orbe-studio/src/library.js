import { PRESETS, isPreset, resolvePresetOptions, sanitizeOverrides } from "./presets.js";

/**
 * Biblioteca SFW de modelos e presets do Orbe Studio.
 *
 * O catálogo é estático e curado: o aplicativo não baixa modelos, não executa
 * nada do catálogo e não inclui conteúdo adulto. O Ollama continua sendo o
 * único responsável por baixar e rodar os modelos.
 */
export const LIBRARY_FORMAT = "orbe-library";
export const LIBRARY_SCHEMA_VERSION = 1;
export const LIBRARY_UPDATED_AT = "2026-12-04";
export const LIBRARY_TIERS = Object.freeze(["low", "mid", "high", "ultra"]);

const MODEL_LIBRARY = Object.freeze([
  {
    id: "qwen2.5-1.5b",
    name: "qwen2.5:1.5b",
    family: "Qwen2.5",
    parameters: "1.5B",
    sizeGb: 1.0,
    minRamGb: 4,
    recommendedRamGb: 8,
    contextTokens: 32768,
    license: "Apache-2.0",
    languages: ["pt_br", "en", "es", "ru"],
    tier: "low",
    description: "Pequeno e rápido; bom para PCs com 4–8 GB de RAM.",
    source: "https://ollama.com/library/qwen2.5",
    sfw: true
  },
  {
    id: "gemma2-2b",
    name: "gemma2:2b",
    family: "Gemma 2",
    parameters: "2B",
    sizeGb: 1.6,
    minRamGb: 4,
    recommendedRamGb: 8,
    contextTokens: 8192,
    license: "Gemma Terms",
    languages: ["pt_br", "en", "es", "ru"],
    tier: "low",
    description: "Compacto e eficiente; uma alternativa leve para máquinas modestas.",
    source: "https://ollama.com/library/gemma2",
    sfw: true
  },
  {
    id: "deepseek-r1-1.5b",
    name: "deepseek-r1:1.5b",
    family: "DeepSeek-R1",
    parameters: "1.5B",
    sizeGb: 1.1,
    minRamGb: 4,
    recommendedRamGb: 8,
    contextTokens: 65536,
    license: "MIT",
    languages: ["pt_br", "en", "es", "ru"],
    tier: "low",
    description: "Raciocínio local em 1.5B; útil para respostas mais pensadas.",
    source: "https://ollama.com/library/deepseek-r1",
    sfw: true
  },
  {
    id: "qwen2.5-3b",
    name: "qwen2.5:3b",
    family: "Qwen2.5",
    parameters: "3B",
    sizeGb: 1.9,
    minRamGb: 8,
    recommendedRamGb: 16,
    contextTokens: 32768,
    license: "Apache-2.0",
    languages: ["pt_br", "en", "es", "ru"],
    tier: "mid",
    description: "Equilíbrio entre qualidade e velocidade para 8–16 GB.",
    source: "https://ollama.com/library/qwen2.5",
    sfw: true
  },
  {
    id: "llama3.2-3b",
    name: "llama3.2:3b",
    family: "Llama 3.2",
    parameters: "3B",
    sizeGb: 2.0,
    minRamGb: 8,
    recommendedRamGb: 16,
    contextTokens: 131072,
    license: "Llama 3.2 Community",
    languages: ["pt_br", "en", "es"],
    tier: "mid",
    description: "Contexto longo e bom multilíngue; alternativa leve da Meta.",
    source: "https://ollama.com/library/llama3.2",
    sfw: true
  },
  {
    id: "phi3.5-3.8b",
    name: "phi3.5:3.8b",
    family: "Phi-3.5",
    parameters: "3.8B",
    sizeGb: 2.2,
    minRamGb: 8,
    recommendedRamGb: 16,
    contextTokens: 131072,
    license: "MIT",
    languages: ["pt_br", "en", "es"],
    tier: "mid",
    description: "Pequeno, eficiente e com contexto longo; licença MIT.",
    source: "https://ollama.com/library/phi3.5",
    sfw: true
  },
  {
    id: "nemotron-mini-4b",
    name: "nemotron-mini",
    family: "Nemotron",
    parameters: "4B",
    sizeGb: 2.7,
    minRamGb: 8,
    recommendedRamGb: 16,
    contextTokens: 4096,
    license: "NVIDIA Open Model License",
    languages: ["en"],
    tier: "mid",
    description: "Compacto e focado em instruções; melhor em inglês.",
    source: "https://ollama.com/library/nemotron-mini",
    sfw: true
  },
  {
    id: "qwen2.5-7b",
    name: "qwen2.5:7b",
    family: "Qwen2.5",
    parameters: "7B",
    sizeGb: 4.7,
    minRamGb: 16,
    recommendedRamGb: 24,
    contextTokens: 32768,
    license: "Apache-2.0",
    languages: ["pt_br", "en", "es", "ru"],
    tier: "high",
    description: "Qualidade sólida para uso diário; recomendado para 16 GB ou mais.",
    source: "https://ollama.com/library/qwen2.5",
    sfw: true
  },
  {
    id: "mistral-7b",
    name: "mistral:7b",
    family: "Mistral",
    parameters: "7B",
    sizeGb: 4.1,
    minRamGb: 16,
    recommendedRamGb: 24,
    contextTokens: 32768,
    license: "Apache-2.0",
    languages: ["en", "multi"],
    tier: "high",
    description: "Clássico 7B, estável e direto; bom para uso geral.",
    source: "https://ollama.com/library/mistral",
    sfw: true
  },
  {
    id: "qwen2.5-14b",
    name: "qwen2.5:14b",
    family: "Qwen2.5",
    parameters: "14B",
    sizeGb: 9.0,
    minRamGb: 24,
    recommendedRamGb: 32,
    contextTokens: 32768,
    license: "Apache-2.0",
    languages: ["pt_br", "en", "es", "ru"],
    tier: "ultra",
    description: "Mais qualidade e contexto; exige 24 GB ou uma GPU com VRAM.",
    source: "https://ollama.com/library/qwen2.5",
    sfw: true
  }
]);

const PRESET_LIBRARY = Object.freeze([
  {
    id: "leve",
    name: "Leve",
    tagline: "Respostas rápidas e menor uso de memória e CPU.",
    base: "economical",
    overrides: { numCtx: 2048, numPredict: 96, temperature: 0.55 },
    minRamGb: 4,
    models: ["qwen2.5-1.5b", "gemma2-2b", "deepseek-r1-1.5b"],
    sfw: true
  },
  {
    id: "equilibrado",
    name: "Equilibrado",
    tagline: "Bom equilíbrio entre qualidade, memória e velocidade.",
    base: "balanced",
    overrides: {},
    minRamGb: 8,
    models: ["qwen2.5-3b", "llama3.2-3b", "phi3.5-3.8b"],
    sfw: true
  },
  {
    id: "criativo",
    name: "Criativo",
    tagline: "Mais variação e respostas longas; use com 16 GB ou mais.",
    base: "balanced",
    overrides: { numCtx: 4096, numPredict: 180, temperature: 0.85, topP: 0.95 },
    minRamGb: 16,
    models: ["qwen2.5-7b", "mistral-7b"],
    sfw: true
  },
  {
    id: "imersivo",
    name: "Imersivo",
    tagline: "Respostas mais longas e detalhadas; usa mais memória.",
    base: "immersive",
    overrides: { numCtx: 8192, numPredict: 240, temperature: 0.8 },
    minRamGb: 24,
    models: ["qwen2.5-14b"],
    sfw: true
  }
]);

export { MODEL_LIBRARY, PRESET_LIBRARY };

/** Faixa conservadora de hardware baseada na RAM e, quando conhecida, na VRAM. */
export function hardwareTier(totalMemoryMb, vramMb = 0) {
  const value = Number(totalMemoryMb);
  const ramTier = !Number.isFinite(value) || value <= 0
    ? "mid"
    : value < 8000
      ? "low"
      : value < 16000
        ? "mid"
        : value < 32000
          ? "high"
          : "ultra";

  const vram = Number(vramMb);
  if (!Number.isFinite(vram) || vram <= 0) return ramTier;

  // A GPU limita o modelo que cabe inteiro na VRAM. Ela nunca melhora a
  // faixa além da RAM disponível; só evita recomendar um modelo grande demais.
  const gpuTier = vram >= 12288 ? "ultra" : vram >= 8192 ? "high" : vram >= 4096 ? "mid" : "low";
  const order = ["low", "mid", "high", "ultra"];
  return order[Math.min(order.indexOf(ramTier), order.indexOf(gpuTier))];
}

/** Recomendação inicial; nunca altera nada sozinha. */
export function recommendationFor(hardware = {}) {
  const vramMb = Math.max(0, Math.round(Number(hardware.gpu?.vramMb ?? hardware.vramMb) || 0));
  const ramTier = hardwareTier(hardware.totalMemoryMb);
  const tier = hardwareTier(hardware.totalMemoryMb, vramMb);
  const table = {
    low: { modelId: "qwen2.5-1.5b", presetId: "leve" },
    mid: { modelId: "qwen2.5-3b", presetId: "equilibrado" },
    high: { modelId: "qwen2.5-7b", presetId: "equilibrado" },
    ultra: { modelId: "qwen2.5-14b", presetId: "imersivo" }
  };
  return {
    ...table[tier],
    reason: tier === ramTier ? `${tier}_memory` : "gpu_vram",
    tier,
    ramTier,
    vramMb
  };
}

/** Confere se um modelo do catálogo já está instalado no Ollama. */
export function isModelInstalled(name, installedModels = []) {
  const names = installedModels instanceof Set
    ? installedModels
    : new Set((Array.isArray(installedModels) ? installedModels : [])
      .map((item) => (typeof item === "string" ? item : item?.name))
      .filter(Boolean)
      .map((item) => String(item)));
  if (names.has(name) || names.has(`${name}:latest`)) return true;
  return [...names].some((item) => item.startsWith(`${name}:`) || item.startsWith(`${name}-`));
}

function resolvePreset(entry) {
  const base = PRESETS[entry.base];
  const overrides = sanitizeOverrides(entry.overrides);
  const options = resolvePresetOptions({
    ...base,
    options: { ...base.options, ...overrides }
  });
  return {
    ...entry,
    base: isPreset(entry.base) ? entry.base : "balanced",
    overrides,
    options,
    numThreadAuto: base.options.numThread === "auto"
  };
}

function modelNameById(id) {
  return MODEL_LIBRARY.find((model) => model.id === id)?.name ?? "";
}

/**
 * Payload da API /api/library. `installedModels` vem do Ollama; `ollama`
 * informa se ele está online. Nada aqui faz download ou altera configuração.
 */
export function libraryPayload({ hardware = {}, installedModels = [], ollama = {} } = {}) {
  const recommendation = recommendationFor(hardware);
  const models = MODEL_LIBRARY.map((model) => ({
    ...model,
    pullCommand: `ollama pull ${model.name}`,
    installed: isModelInstalled(model.name, installedModels),
    recommended: model.id === recommendation.modelId
  }));
  const presets = PRESET_LIBRARY.map((entry) => ({
    ...resolvePreset(entry),
    models: entry.models.map(modelNameById).filter(Boolean),
    recommended: entry.id === recommendation.presetId
  }));

  return {
    format: LIBRARY_FORMAT,
    schemaVersion: LIBRARY_SCHEMA_VERSION,
    updatedAt: LIBRARY_UPDATED_AT,
    sfw: true,
    hardware: {
      ...hardware,
      tier: recommendation.tier,
      ramTier: recommendation.ramTier,
      vramMb: recommendation.vramMb
    },
    recommendation,
    ollama: {
      online: Boolean(ollama.online),
      url: String(ollama.url ?? ""),
      error: String(ollama.error ?? "")
    },
    models,
    presets
  };
}
