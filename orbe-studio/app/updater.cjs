"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { app, BrowserWindow } = require("electron");
const { autoUpdater } = require("electron-updater");
const { updaterAvailability, releaseNotesText, updateErrorText } = require("./updater-state.cjs");

const DEFAULT_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;
const DEFAULT_STARTUP_DELAY_MS = 15 * 1000;

function numberFromEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

/**
 * Controlador do electron-updater. Mantém um estado serializável para a
 * interface, persiste o último resultado em updater-state.json (diagnóstico) e
 * só instala depois de uma ação explícita do usuário.
 */
function createUpdaterController({
  dataDir = "",
  enabled = true,
  log = console,
  onBeforeInstall = null,
  intervalMs = numberFromEnv("ORBE_UPDATE_INTERVAL_MS", DEFAULT_CHECK_INTERVAL_MS),
  startupDelayMs = numberFromEnv("ORBE_UPDATE_STARTUP_DELAY_MS", DEFAULT_STARTUP_DELAY_MS)
} = {}) {
  const availability = updaterAvailability({
    isPackaged: app.isPackaged,
    platform: process.platform,
    portable: Boolean(process.env.PORTABLE_EXECUTABLE_DIR),
    hasUpdateConfig: fs.existsSync(path.join(process.resourcesPath ?? "", "app-update.yml"))
  });

  const state = {
    supported: availability.supported,
    reason: availability.reason,
    enabled: enabled !== false,
    status: availability.supported ? "idle" : "unsupported",
    currentVersion: app.getVersion(),
    version: "",
    releaseDate: "",
    releaseNotes: "",
    percent: 0,
    transferred: 0,
    total: 0,
    bytesPerSecond: 0,
    error: "",
    checkedAt: null
  };

  let timer = null;
  let startupTimer = null;
  let soonTimer = null;
  let checking = false;
  let installing = false;
  let started = false;
  let lastPersistAt = 0;

  function snapshot() {
    return { ...state };
  }

  function persist(force = true) {
    if (!dataDir) return;
    const now = Date.now();
    if (!force && now - lastPersistAt < 1000) return;
    lastPersistAt = now;
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(
        path.join(dataDir, "updater-state.json"),
        `${JSON.stringify({ ...snapshot(), at: new Date().toISOString() }, null, 2)}\n`,
        "utf8"
      );
    } catch {
      // O arquivo é diagnóstico; uma falha de escrita não deve afetar o app.
    }
  }

  function broadcast() {
    const payload = snapshot();
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) {
        try {
          window.webContents.send("orbe:update-status", payload);
        } catch {
          // A janela pode estar fechando.
        }
      }
    }
  }

  function set(patch, { progress = false } = {}) {
    Object.assign(state, patch);
    persist(!progress);
    broadcast();
  }

  function clearTimers() {
    if (timer) clearInterval(timer);
    if (startupTimer) clearTimeout(startupTimer);
    if (soonTimer) clearTimeout(soonTimer);
    timer = null;
    startupTimer = null;
    soonTimer = null;
  }

  function scheduleSoon(delay = 2000) {
    if (soonTimer) clearTimeout(soonTimer);
    soonTimer = setTimeout(() => {
      soonTimer = null;
      if (state.enabled) check();
    }, delay);
  }

  function schedule() {
    clearTimers();
    if (!state.supported) return;
    timer = setInterval(() => {
      if (state.enabled) check();
    }, intervalMs);
    timer.unref?.();
    if (state.enabled) {
      startupTimer = setTimeout(() => {
        startupTimer = null;
        check();
      }, startupDelayMs);
      startupTimer.unref?.();
    }
  }

  function configure() {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowPrerelease = false;
    autoUpdater.allowDowngrade = false;
    autoUpdater.logger = {
      info: (message) => log.info?.(`[update] ${message}`),
      warn: (message) => log.warn?.(`[update] ${message}`),
      error: (message) => log.error?.(`[update] ${message}`),
      debug: () => {}
    };

    // Gancho de teste local: permite apontar para um feed genérico sem mudar
    // o app-update.yml empacotado. Em produção a variável não existe.
    const feedUrl = String(process.env.ORBE_UPDATE_URL ?? "").trim();
    if (feedUrl) {
      autoUpdater.setFeedURL({ provider: "generic", url: feedUrl });
      log.info?.(`[update] feed de teste: ${feedUrl}`);
    }

    autoUpdater.on("checking-for-update", () => {
      checking = true;
      set({ status: "checking", error: "", checkedAt: new Date().toISOString() });
    });

    autoUpdater.on("update-available", (info) => {
      checking = false;
      set({
        status: "available",
        version: String(info?.version ?? ""),
        releaseDate: String(info?.releaseDate ?? ""),
        releaseNotes: releaseNotesText(info),
        percent: 0,
        transferred: 0,
        total: 0,
        bytesPerSecond: 0,
        error: "",
        checkedAt: new Date().toISOString()
      });
      log.info?.(`[update] versão ${info?.version ?? "?"} disponível.`);
    });

    autoUpdater.on("update-not-available", (info) => {
      checking = false;
      set({
        status: "not-available",
        version: String(info?.version ?? ""),
        percent: 0,
        transferred: 0,
        total: 0,
        bytesPerSecond: 0,
        error: "",
        checkedAt: new Date().toISOString()
      });
    });

    autoUpdater.on("download-progress", (progress) => {
      const percent = Number(progress?.percent);
      set({
        status: "downloading",
        percent: Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0,
        transferred: Number(progress?.transferred) || 0,
        total: Number(progress?.total) || 0,
        bytesPerSecond: Number(progress?.bytesPerSecond) || 0,
        error: ""
      }, { progress: true });
    });

    autoUpdater.on("update-downloaded", (info) => {
      checking = false;
      set({
        status: "downloaded",
        version: String(info?.version ?? state.version),
        releaseDate: String(info?.releaseDate ?? state.releaseDate),
        releaseNotes: releaseNotesText(info) || state.releaseNotes,
        percent: 100,
        error: "",
        checkedAt: new Date().toISOString()
      });
      log.info?.(`[update] versão ${info?.version ?? "?"} baixada.`);
      if (process.env.ORBE_UPDATE_URL && process.env.ORBE_UPDATE_AUTO_INSTALL === "1") {
        setTimeout(() => install(), 1500);
      }
    });

    autoUpdater.on("error", (error) => {
      checking = false;
      const message = updateErrorText(error);
      set({ status: "error", error: message });
      log.warn?.(`[update] ${message}`);
    });
  }

  async function check({ manual = false } = {}) {
    if (!state.supported) {
      return { ok: false, error: state.reason || "unsupported", status: snapshot() };
    }
    if (!state.enabled && !manual) {
      return { ok: false, error: "disabled", status: snapshot() };
    }
    if (checking || state.status === "downloading" || state.status === "downloaded") {
      return { ok: true, status: snapshot() };
    }
    checking = true;
    set({ status: "checking", error: "" });
    try {
      autoUpdater.autoDownload = state.enabled;
      await autoUpdater.checkForUpdates();
      return { ok: true, status: snapshot() };
    } catch (error) {
      const message = updateErrorText(error);
      set({ status: "error", error: message });
      return { ok: false, error: message, status: snapshot() };
    } finally {
      checking = false;
    }
  }

  async function download() {
    if (!state.supported) {
      return { ok: false, error: state.reason || "unsupported", status: snapshot() };
    }
    if (state.status === "downloading") return { ok: true, status: snapshot() };
    if (state.status !== "available") {
      return { ok: false, error: "not-available", status: snapshot() };
    }
    set({ status: "downloading", percent: 0, transferred: 0, total: 0, bytesPerSecond: 0, error: "" });
    try {
      await autoUpdater.downloadUpdate();
      return { ok: true, status: snapshot() };
    } catch (error) {
      const message = updateErrorText(error);
      set({ status: "error", error: message });
      return { ok: false, error: message, status: snapshot() };
    }
  }

  async function install() {
    if (state.status !== "downloaded") {
      return { ok: false, error: "not-downloaded", status: snapshot() };
    }
    if (installing) return { ok: true, status: snapshot() };
    installing = true;
    try {
      if (onBeforeInstall) await onBeforeInstall();
    } catch {
      // Mesmo que o gateway demore a fechar, o instalador assume o processo.
    }
    setImmediate(() => {
      try {
        // Instala em silêncio e reabre o app; o usuário confirmou a ação.
        autoUpdater.quitAndInstall(true, true);
      } catch (error) {
        installing = false;
        set({ status: "error", error: updateErrorText(error) });
      }
    });
    return { ok: true, status: snapshot() };
  }

  function setEnabled(value) {
    const enabled = value !== false;
    if (state.enabled === enabled) return snapshot();
    state.enabled = enabled;
    if (state.enabled) {
      schedule();
      if (state.status === "idle" || state.status === "not-available" || state.status === "error") {
        scheduleSoon();
      }
    } else {
      clearTimers();
    }
    persist();
    broadcast();
    return snapshot();
  }

  function start() {
    if (started) return snapshot();
    started = true;
    if (!state.supported) {
      persist();
      return snapshot();
    }
    configure();
    schedule();
    persist();
    return snapshot();
  }

  function dispose() {
    clearTimers();
  }

  return { start, dispose, check, download, install, setEnabled, snapshot };
}

module.exports = { createUpdaterController };
