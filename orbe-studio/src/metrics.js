import os from "node:os";

import { cachedGpuInfo, refreshGpuInfo } from "./gpu.js";

/**
 * Métricas locais de desempenho. Guarda apenas números e identificadores
 * técnicos (modo, modelo, perfil); nunca o texto da conversa.
 */

export const METRICS_LIMIT = 60;
export const METRICS_SCHEMA_VERSION = 1;

const LOW_MEMORY_MB = 8000;
const FAST_MEMORY_MB = 16000;
const FAST_CPU = 8;
const SLOW_AVG_MS = 9000;
const SLOW_P95_MS = 15000;
const FAST_AVG_MS = 3500;

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function round(value) {
  return Math.round(finite(value));
}

function clean(value, max = 80) {
  return String(value ?? "").trim().slice(0, max);
}

function percentile(sorted, fraction) {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * fraction) - 1));
  return sorted[index];
}

export function processMemory() {
  const usage = process.memoryUsage();
  return {
    rssMb: Math.round(usage.rss / (1024 * 1024)),
    heapUsedMb: Math.round(usage.heapUsed / (1024 * 1024))
  };
}

export function hardwareInfo() {
  const cpuCount = typeof os.availableParallelism === "function"
    ? os.availableParallelism()
    : os.cpus().length;
  return {
    cpuCount: Math.max(1, Math.trunc(cpuCount) || 1),
    totalMemoryMb: Math.round(os.totalmem() / (1024 * 1024)),
    freeMemoryMb: Math.round(os.freemem() / (1024 * 1024)),
    platform: process.platform,
    arch: process.arch,
    gpu: cachedGpuInfo() ?? null
  };
}

/** Hardware com GPU/VRAM detectadas; usa o cache para não repetir o processo. */
export async function hardwareInfoAsync({ forceGpu = false } = {}) {
  await refreshGpuInfo({ force: forceGpu });
  return hardwareInfo();
}

export class MetricsStore {
  constructor({ limit = METRICS_LIMIT, now = Date.now } = {}) {
    this.limit = Math.max(1, Math.trunc(limit) || METRICS_LIMIT);
    this.now = now;
    this.samples = [];
  }

  record(input = {}) {
    const stats = input.stats && typeof input.stats === "object" ? input.stats : {};
    const memory = input.memory && typeof input.memory === "object" ? input.memory : processMemory();
    const sample = {
      at: finite(input.at, this.now()),
      mode: clean(input.mode, 20) || "mock",
      model: clean(input.model, 120),
      profileId: clean(input.profileId, 80),
      source: input.source === "test" ? "test" : "game",
      elapsedMs: Math.max(0, round(input.elapsedMs)),
      queueMs: Math.max(0, round(input.queueMs)),
      promptTokens: Math.max(0, round(stats.promptTokens)),
      outputTokens: Math.max(0, round(stats.outputTokens)),
      totalMs: Math.max(0, round(stats.totalMs)),
      loadMs: Math.max(0, round(stats.loadMs)),
      evalMs: Math.max(0, round(stats.evalMs)),
      promptEvalMs: Math.max(0, round(stats.promptEvalMs)),
      retry: stats.retry ? clean(stats.retry, 20) : "",
      rssMb: Math.max(0, round(memory.rssMb)),
      heapUsedMb: Math.max(0, round(memory.heapUsedMb))
    };
    this.samples.push(sample);
    if (this.samples.length > this.limit) {
      this.samples.splice(0, this.samples.length - this.limit);
    }
    return { ...sample };
  }

  list() {
    return this.samples.map((sample) => ({ ...sample }));
  }

  clear() {
    this.samples = [];
  }

  summary(samples = this.samples) {
    if (samples.length === 0) {
      return {
        count: 0,
        avgMs: 0,
        p50Ms: 0,
        p95Ms: 0,
        minMs: 0,
        maxMs: 0,
        avgLoadMs: 0,
        avgPromptTokens: 0,
        avgOutputTokens: 0,
        avgTokensPerSecond: 0,
        retries: 0,
        lastAt: null,
        avgRssMb: 0,
        avgHeapUsedMb: 0
      };
    }

    const elapsed = samples.map((sample) => sample.elapsedMs).sort((a, b) => a - b);
    const total = samples.reduce((sum, sample) => sum + sample.elapsedMs, 0);
    const load = samples.reduce((sum, sample) => sum + sample.loadMs, 0);
    const promptTokens = samples.reduce((sum, sample) => sum + sample.promptTokens, 0);
    const outputTokens = samples.reduce((sum, sample) => sum + sample.outputTokens, 0);
    const generationMs = samples.reduce(
      (sum, sample) => sum + (sample.evalMs > 0 ? sample.evalMs : sample.elapsedMs),
      0
    );
    const rss = samples.reduce((sum, sample) => sum + sample.rssMb, 0);
    const heap = samples.reduce((sum, sample) => sum + sample.heapUsedMb, 0);
    const retries = samples.filter((sample) => sample.retry).length;

    return {
      count: samples.length,
      avgMs: Math.round(total / samples.length),
      p50Ms: Math.round(percentile(elapsed, 0.5)),
      p95Ms: Math.round(percentile(elapsed, 0.95)),
      minMs: elapsed[0],
      maxMs: elapsed[elapsed.length - 1],
      avgLoadMs: Math.round(load / samples.length),
      avgPromptTokens: Math.round(promptTokens / samples.length),
      avgOutputTokens: Math.round(outputTokens / samples.length),
      avgTokensPerSecond: generationMs > 0
        ? Math.round((outputTokens / (generationMs / 1000)) * 10) / 10
        : 0,
      retries,
      lastAt: samples[samples.length - 1].at,
      avgRssMb: Math.round(rss / samples.length),
      avgHeapUsedMb: Math.round(heap / samples.length)
    };
  }

  /**
   * Recomendação conservadora: prioriza memória disponível e latência medida.
   * Nunca troca o preset sozinha; a interface oferece o botão ao usuário.
   */
  recommendation(hardware = hardwareInfo()) {
    // O modo de teste não mede modelo real; não deve influenciar o preset.
    const summary = this.summary(this.samples.filter((sample) => sample.mode !== "mock"));
    const totalMemoryMb = finite(hardware.totalMemoryMb);
    const cpuCount = Math.max(1, finite(hardware.cpuCount, 1));

    if (totalMemoryMb > 0 && totalMemoryMb < LOW_MEMORY_MB) {
      return this.#recommend("economical", "low_memory", summary);
    }
    if (summary.count >= 3 && (summary.avgMs > SLOW_AVG_MS || summary.p95Ms > SLOW_P95_MS)) {
      return this.#recommend("economical", "slow_responses", summary);
    }
    if (
      summary.count >= 3
      && summary.avgMs > 0
      && summary.avgMs < FAST_AVG_MS
      && totalMemoryMb >= FAST_MEMORY_MB
      && cpuCount >= FAST_CPU
    ) {
      return this.#recommend("immersive", "fast_responses", summary);
    }
    return this.#recommend("balanced", "default", summary);
  }

  #recommend(preset, reason, summary) {
    return {
      preset,
      reason,
      samples: summary.count,
      avgMs: summary.avgMs,
      p95Ms: summary.p95Ms
    };
  }
}
