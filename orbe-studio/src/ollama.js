import { execFile as nodeExecFile, spawn as nodeSpawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Gerenciador do Ollama.
 *
 * O Orbe Studio continua falando com o Ollama pela API local, mas agora também
 * pode iniciar/parar o servidor que ele mesmo abriu, baixar e remover modelos
 * com progresso, medir desempenho e mostrar o uso em disco. Nada é instalado
 * silenciosamente: o download só começa quando o usuário pede.
 */

const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9._/@:-]{0,199}$/;
const KEEP_ALIVE = /^(?:-1|0|[1-9]\d*(?:s|m|h))$/;

export function cleanModelName(value) {
  const name = String(value ?? "").trim();
  if (!name || name.length > 200) return "";
  if (!MODEL_NAME.test(name)) return "";
  if (name.includes("..")) return "";
  return name;
}

export function normalizeKeepAlive(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  return KEEP_ALIVE.test(text) ? text : "";
}

/**
 * O Ollama aceita durações como "5m", mas -1 e 0 precisam ser números.
 * Enviar "-1" como texto faz o servidor responder
 * `time: missing unit in duration "-1"`.
 */
export function keepAlivePayload(value) {
  const text = normalizeKeepAlive(value);
  if (!text) return undefined;
  if (text === "-1" || text === "0") return Number(text);
  return text;
}

export function normalizeOllamaModels(models) {
  return (Array.isArray(models) ? models : [])
    .map((model) => ({
      name: String(model?.name ?? model?.model ?? ""),
      size: Number(model?.size) || 0,
      digest: String(model?.digest ?? ""),
      modifiedAt: model?.modified_at ?? null,
      parameterSize: String(model?.details?.parameter_size ?? ""),
      quantization: String(model?.details?.quantization_level ?? ""),
      family: String(model?.details?.family ?? "")
    }))
    .filter((model) => model.name)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

function normalizeLoaded(models) {
  return (Array.isArray(models) ? models : [])
    .map((model) => ({
      name: String(model?.name ?? model?.model ?? ""),
      size: Number(model?.size) || 0,
      sizeVram: Number(model?.size_vram) || 0,
      expiresAt: model?.expires_at ?? null
    }))
    .filter((model) => model.name);
}

function friendlyError(error) {
  const message = String(error?.message ?? "");
  if (error?.name === "TimeoutError" || /timeout/i.test(message)) {
    return "O Ollama não respondeu a tempo.";
  }
  if (/fetch failed|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH/i.test(message)) {
    return "Não consegui conectar ao Ollama. Verifique se ele está aberto.";
  }
  return `Ollama indisponível: ${message}`;
}

function isLocalHost(hostname) {
  return ["127.0.0.1", "localhost", "::1", "[::1]"].includes(String(hostname).toLowerCase());
}

function combineSignals(signals) {
  const list = signals.filter(Boolean);
  if (list.length === 0) return undefined;
  if (list.length === 1) return list[0];
  if (typeof AbortSignal.any === "function") return AbortSignal.any(list);
  const controller = new AbortController();
  for (const signal of list) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      break;
    }
    signal.addEventListener("abort", () => controller.abort(signal.reason), { once: true });
  }
  return controller.signal;
}

async function readNdjson(response, onEvent) {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index;
      while ((index = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (!line) continue;
        try {
          await onEvent(JSON.parse(line));
        } catch {
          // Linhas parciais ou eventos desconhecidos são ignorados.
        }
      }
    }
    const rest = buffer.trim();
    if (rest) {
      try {
        await onEvent(JSON.parse(rest));
      } catch {
        // Última linha incompleta: o download será reportado pelo próximo status.
      }
    }
  } finally {
    reader.releaseLock?.();
  }
}

function diskInfo(modelsDir, modelsBytes, modelsCount) {
  const info = {
    modelsBytes,
    modelsCount,
    path: modelsDir,
    pathKnown: Boolean(modelsDir),
    freeBytes: 0,
    totalBytes: 0
  };
  if (!modelsDir) return info;
  let statPath = modelsDir;
  try {
    if (!fs.existsSync(statPath)) statPath = path.dirname(statPath);
    const stats = fs.statfsSync(statPath);
    info.freeBytes = Number(stats.bavail) * Number(stats.bsize);
    info.totalBytes = Number(stats.blocks) * Number(stats.bsize);
  } catch {
    // Em alguns sistemas de arquivos o statfs não está disponível.
  }
  return info;
}

export function defaultModelsDir(env = process.env, platform = process.platform) {
  const configured = String(env.OLLAMA_MODELS ?? "").trim();
  if (configured) return configured;
  const home = os.homedir();
  if (!home) return "";
  if (platform === "win32") return path.join(home, ".ollama", "models");
  return path.join(home, ".ollama", "models");
}

export class OllamaManager {
  constructor({
    url = "http://127.0.0.1:11434",
    log = console,
    fetchImpl = globalThis.fetch,
    spawnImpl = nodeSpawn,
    execFileImpl = nodeExecFile,
    platform = process.platform,
    env = process.env,
    now = () => Date.now(),
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    modelsDir = ""
  } = {}) {
    this.url = String(url || "http://127.0.0.1:11434").replace(/\/+$/, "");
    this.log = log;
    this.fetch = fetchImpl;
    this.spawn = spawnImpl;
    this.execFile = execFileImpl;
    this.platform = platform;
    this.env = env;
    this.now = now;
    this.sleep = sleep;
    this.modelsDir = modelsDir || defaultModelsDir(env, platform);
    this.child = null;
    this.managed = false;
    this.starting = null;
    this.stopping = false;
    this.output = [];
    this.lastError = "";
    this.cache = { at: 0, value: null };
    this.pullController = null;
    this.pullModel = "";
    this.benchmarking = false;
  }

  get host() {
    try {
      return new URL(this.url);
    } catch {
      return null;
    }
  }

  get local() {
    const host = this.host;
    return Boolean(host && isLocalHost(host.hostname));
  }

  invalidate() {
    this.cache = { at: 0, value: null };
  }

  rememberOutput(chunk) {
    const text = String(chunk ?? "");
    if (!text) return;
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      this.output.push(trimmed);
    }
    if (this.output.length > 40) this.output.splice(0, this.output.length - 40);
  }

  outputTail() {
    return this.output.slice(-6).join(" · ").slice(0, 600);
  }

  async request(pathname, { method = "GET", body, signal, timeoutMs = 5000 } = {}) {
    const timeout = timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : null;
    const response = await this.fetch(`${this.url}${pathname}`, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: combineSignals([signal, timeout])
    });
    return response;
  }

  async json(pathname, options = {}) {
    const response = await this.request(pathname, options);
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Ollama HTTP ${response.status}: ${detail.slice(0, 200)}`);
    }
    return response.json();
  }

  async online({ timeoutMs = 2000 } = {}) {
    try {
      const data = await this.json("/api/version", { timeoutMs });
      return { online: true, version: String(data?.version ?? "") };
    } catch (error) {
      return { online: false, version: "", error: friendlyError(error) };
    }
  }

  async status({ refresh = false } = {}) {
    if (!refresh && this.cache.value && this.now() - this.cache.at < 2000) {
      return this.cache.value;
    }
    if (this.starting) {
      return {
        online: false,
        starting: true,
        stopping: false,
        version: "",
        url: this.url,
        managed: this.managed,
        local: this.local,
        canStart: this.local && !this.starting,
        canStop: this.managed,
        error: "",
        models: [],
        loaded: [],
        disk: diskInfo(this.modelsDir, 0, 0)
      };
    }

    let version = "";
    let models = [];
    let loaded = [];
    let error = "";
    try {
      const versionData = await this.json("/api/version", { timeoutMs: 2500 });
      version = String(versionData?.version ?? "");
      const tags = await this.json("/api/tags", { timeoutMs: 4000 });
      models = normalizeOllamaModels(tags?.models);
      try {
        const ps = await this.json("/api/ps", { timeoutMs: 2500 });
        loaded = normalizeLoaded(ps?.models);
      } catch {
        // /api/ps existe nas versões recentes; a ausência não derruba o status.
      }
    } catch (requestError) {
      error = friendlyError(requestError);
    }

    const modelsBytes = models.reduce((total, model) => total + (model.size || 0), 0);
    const value = {
      online: Boolean(version) && !error,
      starting: false,
      stopping: this.stopping,
      version,
      url: this.url,
      managed: this.managed,
      local: this.local,
      canStart: this.local && !this.managed && !this.stopping,
      canStop: this.managed,
      error,
      models,
      loaded,
      disk: diskInfo(this.modelsDir, modelsBytes, models.length)
    };
    this.cache = { at: this.now(), value };
    return value;
  }

  async findExecutable() {
    const explicit = String(this.env.OLLAMA_EXE ?? "").trim();
    const candidates = [];
    if (explicit) candidates.push(explicit);
    if (this.platform === "win32") {
      const local = String(this.env.LOCALAPPDATA ?? "").trim();
      const programFiles = String(this.env.ProgramFiles ?? "").trim();
      const programFilesX86 = String(this.env["ProgramFiles(x86)"] ?? "").trim();
      if (local) candidates.push(path.join(local, "Programs", "Ollama", "ollama.exe"));
      if (programFiles) candidates.push(path.join(programFiles, "Ollama", "ollama.exe"));
      if (programFilesX86) candidates.push(path.join(programFilesX86, "Ollama", "ollama.exe"));
      for (const entry of String(this.env.PATH ?? "").split(path.delimiter)) {
        if (entry) candidates.push(path.join(entry, "ollama.exe"));
      }
    } else {
      for (const entry of String(this.env.PATH ?? "").split(path.delimiter)) {
        if (entry) candidates.push(path.join(entry, "ollama"));
      }
    }
    for (const candidate of candidates) {
      try {
        if (candidate && fs.existsSync(candidate)) return candidate;
      } catch {
        // Caminho inválido no PATH: continua procurando.
      }
    }
    return "";
  }

  async waitForOnline({ timeoutMs = 20000, intervalMs = 500 } = {}) {
    const deadline = this.now() + timeoutMs;
    while (this.now() < deadline) {
      const state = await this.online({ timeoutMs: 1500 });
      if (state.online) return state;
      if (!this.child) return { online: false, version: "", error: this.lastError || "O processo do Ollama encerrou." };
      await this.sleep(intervalMs);
    }
    return { online: false, version: "", error: "O Ollama não ficou pronto a tempo." };
  }

  async start() {
    if (this.starting) return this.starting;
    const current = await this.online({ timeoutMs: 1500 });
    if (current.online) {
      return { ok: true, alreadyOnline: true, version: current.version, managed: this.managed };
    }
    if (!this.local) {
      return { ok: false, error: "Só é possível iniciar o Ollama quando o endereço é local (127.0.0.1)." };
    }

    this.starting = (async () => {
      const executable = await this.findExecutable();
      if (!executable) {
        this.starting = null;
        return {
          ok: false,
          error: "Ollama não encontrado. Instale em ollama.com/download ou defina OLLAMA_EXE."
        };
      }

      const host = this.host;
      const env = { ...this.env };
      if (host) env.OLLAMA_HOST = `${host.hostname}:${host.port || "11434"}`;
      let child;
      try {
        child = this.spawn(executable, ["serve"], {
          windowsHide: true,
          stdio: ["ignore", "pipe", "pipe"],
          env
        });
      } catch (error) {
        this.starting = null;
        return { ok: false, error: `Não consegui iniciar o Ollama: ${error.message}` };
      }

      this.child = child;
      this.managed = true;
      this.stopping = false;
      this.lastError = "";
      this.output = [];
      child.stdout?.on?.("data", (chunk) => this.rememberOutput(chunk));
      child.stderr?.on?.("data", (chunk) => this.rememberOutput(chunk));
      child.on?.("error", (error) => {
        this.lastError = `Não consegui iniciar o Ollama: ${error.message}`;
      });
      child.on?.("exit", (code) => {
        if (!this.stopping) {
          this.lastError = this.outputTail() || `O Ollama encerrou (código ${code ?? "?"}).`;
        }
        this.child = null;
        this.managed = false;
        this.invalidate();
      });

      const ready = await this.waitForOnline();
      this.starting = null;
      this.invalidate();
      if (!ready.online) {
        this.stopping = true;
        try {
          child.kill();
        } catch {
          // O processo já pode ter encerrado.
        }
        this.child = null;
        this.managed = false;
        this.stopping = false;
        return {
          ok: false,
          error: ready.error || this.lastError || "O Ollama não ficou pronto a tempo.",
          output: this.outputTail()
        };
      }
      this.log.info?.(`[gateway] Ollama iniciado em ${this.url}.`);
      return { ok: true, started: true, version: ready.version, pid: child.pid ?? null, managed: true };
    })();

    return this.starting;
  }

  async stop() {
    if (!this.child) {
      return {
        ok: false,
        managed: false,
        error: "O Ollama não foi iniciado pelo Orbe Studio. Feche-o pelo aplicativo ou pela bandeja do Windows."
      };
    }
    this.stopping = true;
    const child = this.child;
    const pid = child.pid;
    try {
      child.kill();
    } catch {
      // Continua para o taskkill no Windows.
    }
    const deadline = this.now() + 5000;
    while (this.child && this.now() < deadline) {
      await this.sleep(150);
    }
    if (this.child && this.platform === "win32" && pid) {
      await new Promise((resolve) => {
        this.execFile("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true }, () => resolve());
      });
      await this.sleep(300);
    }
    const stopped = !this.child;
    this.child = null;
    this.managed = false;
    this.stopping = false;
    this.invalidate();
    if (stopped) this.log.info?.("[gateway] Ollama parado pelo Orbe Studio.");
    return stopped
      ? { ok: true, stopped: true }
      : { ok: false, error: "Não consegui parar o Ollama. Feche-o pela bandeja do Windows." };
  }

  async pull(model, { signal, onProgress } = {}) {
    const name = cleanModelName(model);
    if (!name) {
      const error = new Error("nome de modelo inválido");
      error.status = 400;
      throw error;
    }
    if (this.pullController) {
      const error = new Error(`já existe um download em andamento (${this.pullModel})`);
      error.status = 409;
      throw error;
    }

    this.pullController = new AbortController();
    this.pullModel = name;
    const controller = this.pullController;
    const combined = combineSignals([controller.signal, signal]);
    const layers = new Map();
    let last = null;

    const emit = (event) => {
      onProgress?.(event);
    };

    try {
      const response = await this.request("/api/pull", {
        method: "POST",
        body: { name, stream: true },
        signal: combined,
        timeoutMs: 0
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error(`Ollama HTTP ${response.status}: ${detail.slice(0, 200)}`);
      }

      await readNdjson(response, (event) => {
        last = event;
        if (event?.digest && Number.isFinite(Number(event.total))) {
          layers.set(event.digest, {
            total: Number(event.total) || 0,
            completed: Number(event.completed) || 0
          });
        }
        const totals = [...layers.values()].reduce((acc, layer) => {
          acc.completed += layer.completed;
          acc.total += layer.total;
          return acc;
        }, { completed: 0, total: 0 });
        const fallbackTotal = Number(event?.total) || 0;
        const fallbackCompleted = Number(event?.completed) || 0;
        const total = totals.total || fallbackTotal;
        const completed = totals.total ? totals.completed : fallbackCompleted;
        const percent = total > 0 ? Math.min(100, Math.round((completed / total) * 1000) / 10) : null;
        emit({
          model: name,
          status: String(event?.status ?? ""),
          digest: String(event?.digest ?? ""),
          completed,
          total,
          percent
        });
      });

      this.log.info?.(`[gateway] Modelo ${name} baixado pelo Ollama.`);
      this.invalidate();
      return {
        ok: true,
        model: name,
        status: String(last?.status ?? "success"),
        bytes: [...layers.values()].reduce((total, layer) => total + layer.total, 0)
      };
    } catch (error) {
      if (error?.name === "AbortError") {
        const aborted = new Error("download cancelado");
        aborted.name = "AbortError";
        throw aborted;
      }
      throw error;
    } finally {
      this.pullController = null;
      this.pullModel = "";
      this.invalidate();
    }
  }

  async remove(model) {
    const name = cleanModelName(model);
    if (!name) {
      const error = new Error("nome de modelo inválido");
      error.status = 400;
      throw error;
    }
    const response = await this.request("/api/delete", {
      method: "DELETE",
      body: { name },
      timeoutMs: 15000
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Ollama HTTP ${response.status}: ${detail.slice(0, 200)}`);
    }
    this.log.info?.(`[gateway] Modelo ${name} removido pelo Ollama.`);
    this.invalidate();
    return { ok: true, model: name };
  }

  async unload(model) {
    const name = cleanModelName(model);
    if (!name) {
      const error = new Error("nome de modelo inválido");
      error.status = 400;
      throw error;
    }
    const response = await this.request("/api/generate", {
      method: "POST",
      body: { model: name, keep_alive: 0 },
      timeoutMs: 15000
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Ollama HTTP ${response.status}: ${detail.slice(0, 200)}`);
    }
    this.invalidate();
    return { ok: true, model: name };
  }

  async benchmark(model, { runs = 2, prompt = "", keepAlive = "", signal } = {}) {
    const name = cleanModelName(model);
    if (!name) {
      const error = new Error("nome de modelo inválido");
      error.status = 400;
      throw error;
    }
    if (this.benchmarking) {
      const error = new Error("já existe um benchmark em andamento");
      error.status = 409;
      throw error;
    }

    this.benchmarking = true;
    const count = Math.min(3, Math.max(1, Number(runs) || 1));
    const text = String(prompt ?? "").trim().slice(0, 500) || "Responda em uma frase curta: qual é a sua cor favorita?";
    const results = [];
    try {
      for (let index = 0; index < count; index += 1) {
        const started = this.now();
        const response = await this.request("/api/generate", {
          method: "POST",
          body: {
            model: name,
            prompt: text,
            stream: false,
            options: { num_predict: 48, temperature: 0.2 },
            keep_alive: keepAlivePayload(keepAlive)
          },
          signal,
          timeoutMs: 180000
        });
        if (!response.ok) {
          const detail = await response.text().catch(() => "");
          throw new Error(`Ollama HTTP ${response.status}: ${detail.slice(0, 200)}`);
        }
        const data = await response.json();
        const evalMs = Number(data?.eval_duration) / 1e6;
        const promptEvalMs = Number(data?.prompt_eval_duration) / 1e6;
        const loadMs = Number(data?.load_duration) / 1e6;
        const evalTokens = Number(data?.eval_count) || 0;
        const promptTokens = Number(data?.prompt_eval_count) || 0;
        results.push({
          index: index + 1,
          loadMs: Math.round(loadMs),
          promptEvalMs: Math.round(promptEvalMs),
          evalMs: Math.round(evalMs),
          totalMs: Math.round(this.now() - started),
          promptTokens,
          evalTokens,
          tokensPerSecond: evalMs > 0 && evalTokens > 0
            ? Math.round((evalTokens / (evalMs / 1000)) * 10) / 10
            : null,
          promptTokensPerSecond: promptEvalMs > 0 && promptTokens > 0
            ? Math.round((promptTokens / (promptEvalMs / 1000)) * 10) / 10
            : null,
          response: String(data?.response ?? "").trim().slice(0, 200)
        });
      }

      const measured = results.filter((run) => Number.isFinite(run.tokensPerSecond));
      const average = measured.length
        ? Math.round((measured.reduce((total, run) => total + run.tokensPerSecond, 0) / measured.length) * 10) / 10
        : null;
      const best = measured.length
        ? Math.max(...measured.map((run) => run.tokensPerSecond))
        : null;
      this.log.info?.(`[gateway] Benchmark de ${name}: ${average ?? "?"} tokens/s.`);
      return {
        ok: true,
        model: name,
        prompt: text,
        runs: results,
        summary: {
          runs: results.length,
          averageTokensPerSecond: average,
          bestTokensPerSecond: best,
          firstLoadMs: results[0]?.loadMs ?? 0,
          lastLoadMs: results[results.length - 1]?.loadMs ?? 0
        }
      };
    } finally {
      this.benchmarking = false;
      this.invalidate();
    }
  }

  async dispose() {
    if (this.pullController) this.pullController.abort();
    if (this.child) {
      this.stopping = true;
      try {
        this.child.kill();
      } catch {
        // O processo já pode ter encerrado.
      }
      this.child = null;
      this.managed = false;
    }
  }
}
