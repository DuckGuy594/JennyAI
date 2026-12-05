import os from "node:os";

import { keepAlivePayload } from "./ollama.js";

/**
 * Presets de "potência" e opções aceitas pelo Ollama.
 * O objetivo é esconder a complexidade atrás de três perfis, mantendo um
 * painel avançado para quem quiser ajustar cada parâmetro.
 */
export const PRESETS = Object.freeze({
  economical: {
    id: "economical",
    name: "Econômico",
    tagline: "Respostas rápidas e menor uso de memória e CPU.",
    keepAlive: "10m",
    options: {
      numCtx: 2048,
      numPredict: 80,
      temperature: 0.5,
      topP: 0.85,
      topK: 30,
      repeatPenalty: 1.15,
      // Metade dos núcleos fica livre para o jogo.
      numThread: "auto"
    }
  },
  balanced: {
    id: "balanced",
    name: "Equilibrado",
    tagline: "Bom equilíbrio entre qualidade, memória e velocidade.",
    keepAlive: "10m",
    options: {
      numCtx: 4096,
      numPredict: 120,
      temperature: 0.65,
      topP: 0.9,
      topK: 40,
      repeatPenalty: 1.15,
      numThread: "auto"
    }
  },
  immersive: {
    id: "immersive",
    name: "Imersivo",
    tagline: "Respostas mais longas e detalhadas; usa mais memória.",
    keepAlive: "15m",
    options: {
      numCtx: 4096,
      numPredict: 200,
      temperature: 0.75,
      topP: 0.92,
      topK: 50,
      repeatPenalty: 1.15,
      numThread: "auto"
    }
  }
});

/** Metade dos núcleos lógicos, deixando a outra metade para o jogo. */
export function autoThreadCount() {
  const cores = typeof os.availableParallelism === "function"
    ? os.availableParallelism()
    : os.cpus().length;
  return Math.max(1, Math.floor((cores || 4) / 2));
}

/** Resolve "auto" para o número de threads desta máquina. */
export function resolvePresetOptions(preset, cpuCount = autoThreadCount()) {
  const options = { ...preset.options };
  if (options.numThread === "auto") options.numThread = cpuCount;
  return options;
}

const LIMITS = {
  numCtx: [512, 32768],
  numPredict: [16, 2048],
  temperature: [0, 2],
  topP: [0, 1],
  topK: [0, 200],
  repeatPenalty: [0.5, 2],
  numGpu: [-1, 999],
  numThread: [1, 64],
  timeoutMs: [1000, 600000]
};

export function presetList() {
  return Object.values(PRESETS).map((preset) => ({
    id: preset.id,
    name: preset.name,
    tagline: preset.tagline,
    numThreadAuto: preset.options.numThread === "auto",
    options: resolvePresetOptions(preset)
  }));
}

export function isPreset(id) {
  return Object.hasOwn(PRESETS, id);
}

/** Mantém apenas chaves conhecidas e valores numéricos dentro dos limites. */
export function sanitizeOverrides(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const out = {};
  for (const [key, [min, max]] of Object.entries(LIMITS)) {
    if (!Object.hasOwn(input, key)) continue;
    const value = Number(input[key]);
    if (!Number.isFinite(value)) continue;
    out[key] = Math.min(max, Math.max(min, value));
  }
  return out;
}

/**
 * Mescla o preset do agente com os overrides e devolve o formato que o
 * Ollama espera. `timeoutMs` não é opção do Ollama e fica separado.
 */
export function resolveLlmSettings(config, agent = {}) {
  const preset = PRESETS[agent.preset] ?? PRESETS.balanced;
  const merged = { ...preset.options, ...sanitizeOverrides(agent.overrides) };
  const options = {
    num_ctx: merged.numCtx,
    num_predict: merged.numPredict,
    temperature: merged.temperature,
    top_p: merged.topP,
    top_k: merged.topK,
    repeat_penalty: merged.repeatPenalty
  };

  if (merged.numGpu !== undefined) options.num_gpu = merged.numGpu;
  if (merged.numThread !== undefined) {
    options.num_thread = merged.numThread === "auto" ? autoThreadCount() : merged.numThread;
  }

  // Na nuvem o modelo é global (definido em Configurações), porque os nomes de
  // modelo do Ollama não existem nos outros provedores. No modo local cada
  // personagem continua podendo ter o seu.
  const mode = String(config.llm?.mode ?? "mock").toLowerCase();
  const providerModel = mode === "openai"
    ? config.llm?.openaiModel
    : mode === "gemini"
      ? config.llm?.geminiModel
      : "";
  const model = String(providerModel || agent.model || config.llm.model || "").trim();

  return {
    model,
    preset: preset.id,
    options,
    timeoutMs: merged.timeoutMs ?? config.llm.timeoutMs ?? 120000,
    keepAlive: keepAlivePayload(config.llm.keepAliveOverride) ?? preset.keepAlive ?? config.llm.keepAlive ?? "5m"
  };
}
