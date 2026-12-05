const { app, BrowserWindow, Menu, Tray, dialog, ipcMain, nativeImage, shell, safeStorage } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { createUpdaterController } = require("./updater.cjs");
const {
  DEFAULTS: DEFAULT_PREFERENCES,
  normalizePreferences,
  readPreferences,
  writePreferences
} = require("./preferences.cjs");

const APP_ROOT = path.join(__dirname, "..");
const WINDOW_STATE_FILE = "window-state.json";

let mainWindow = null;
let gateway = null;
let gatewayBaseUrl = "";
let dataDir = "";
let shuttingDown = false;
let updater = null;
let updaterIpcRegistered = false;
let tray = null;
let preferences = { ...DEFAULT_PREFERENCES };

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

function windowStatePath() {
  return path.join(app.getPath("userData"), WINDOW_STATE_FILE);
}

function readWindowState() {
  try {
    const parsed = JSON.parse(fs.readFileSync(windowStatePath(), "utf8"));
    const width = Number(parsed.width);
    const height = Number(parsed.height);
    return {
      width: Number.isFinite(width) ? Math.min(1920, Math.max(980, width)) : 1280,
      height: Number.isFinite(height) ? Math.min(1400, Math.max(660, height)) : 840,
      maximized: Boolean(parsed.maximized)
    };
  } catch {
    return { width: 1280, height: 840, maximized: false };
  }
}

function saveWindowState(window) {
  if (!window || window.isDestroyed()) return;
  try {
    const bounds = window.getNormalBounds();
    fs.writeFileSync(windowStatePath(), JSON.stringify({
      width: bounds.width,
      height: bounds.height,
      maximized: window.isMaximized()
    }, null, 2));
  } catch {
    // O estado da janela é conveniência; não deve impedir o encerramento.
  }
}

function publicPreferences() {
  return {
    ...preferences,
    packaged: app.isPackaged,
    autoStartSupported: app.isPackaged
  };
}

/**
 * No Windows, o Electron grava a entrada em Run com o caminho do executável.
 * `--hidden` faz o app subir direto na bandeja quando o Windows o inicia.
 * Fora do pacote (npm start) a opção fica desligada para não registrar o
 * electron.exe de desenvolvimento.
 */
function applyAutoStart(enabled) {
  if (!app.isPackaged) return false;
  const value = enabled === true;
  const args = value ? ["--hidden"] : [];
  try {
    app.setLoginItemSettings({
      openAtLogin: value,
      path: process.execPath,
      args
    });
    return app.getLoginItemSettings({ path: process.execPath, args }).openAtLogin === value;
  } catch (error) {
    console.warn(`[orbe] não consegui atualizar a inicialização com o Windows: ${error.message}`);
    return false;
  }
}

function setAppPreferences(patch = {}) {
  const next = normalizePreferences({ ...preferences, ...(patch ?? {}) });
  let error = "";
  if (next.autoStart !== preferences.autoStart || next.autoStart) {
    const applied = applyAutoStart(next.autoStart);
    if (next.autoStart && !applied) {
      next.autoStart = false;
      error = "autoStart";
    }
  }

  preferences = writePreferences(app.getPath("userData"), next);
  updateTrayMenu();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("orbe:app-preferences-changed", publicPreferences());
  }
  return { ...publicPreferences(), error };
}

function trayText() {
  const locale = String(app.getLocale() || "en").toLowerCase();
  if (locale.startsWith("pt")) {
    return {
      open: "Abrir Orbe Studio",
      hide: "Ocultar janela",
      closeToTray: "Fechar para a bandeja",
      autoStart: "Iniciar com o Windows",
      quit: "Sair"
    };
  }
  if (locale.startsWith("es")) {
    return {
      open: "Abrir Orbe Studio",
      hide: "Ocultar ventana",
      closeToTray: "Cerrar a la bandeja",
      autoStart: "Iniciar con Windows",
      quit: "Salir"
    };
  }
  if (locale.startsWith("ru")) {
    return {
      open: "Открыть Orbe Studio",
      hide: "Скрыть окно",
      closeToTray: "Закрывать в трей",
      autoStart: "Запускать с Windows",
      quit: "Выход"
    };
  }
  return {
    open: "Open Orbe Studio",
    hide: "Hide window",
    closeToTray: "Close to tray",
    autoStart: "Start with Windows",
    quit: "Quit"
  };
}

function updateTrayMenu() {
  if (!tray) return;
  const text = trayText();
  const visible = Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible());
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: text.open, click: () => showWindow() },
    { label: text.hide, enabled: visible, click: () => mainWindow?.hide() },
    { type: "separator" },
    {
      label: text.closeToTray,
      type: "checkbox",
      checked: preferences.closeToTray,
      click: (item) => setAppPreferences({ closeToTray: item.checked })
    },
    {
      label: text.autoStart,
      type: "checkbox",
      checked: preferences.autoStart,
      enabled: app.isPackaged,
      click: (item) => setAppPreferences({ autoStart: item.checked })
    },
    { type: "separator" },
    { label: text.quit, click: () => app.quit() }
  ]));
}

function createTray() {
  if (tray) return tray;
  let icon = nativeImage.createFromPath(path.join(__dirname, "assets/icon.png"));
  if (icon.isEmpty()) icon = nativeImage.createFromPath(path.join(__dirname, "assets/icon.ico"));
  if (!icon.isEmpty()) icon = icon.resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip("Orbe Studio");
  tray.on("click", () => toggleWindow());
  updateTrayMenu();
  return tray;
}

function showWindow() {
  if (!gatewayBaseUrl) return;
  if (!mainWindow || mainWindow.isDestroyed()) mainWindow = createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function toggleWindow() {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
    mainWindow.hide();
  } else {
    showWindow();
  }
}

async function importModule(relativePath) {
  return import(pathToFileURL(path.join(APP_ROOT, relativePath)).href);
}

/**
 * Adaptador do safeStorage para o gateway. No Windows isso usa DPAPI e
 * vincula o secrets.json ao usuário do sistema. Se o Electron não conseguir
 * criptografar, o SecretsStore mantém o comportamento explícito de texto puro.
 */
function createSecretCrypto() {
  return {
    isAvailable: () => {
      try {
        return safeStorage.isEncryptionAvailable();
      } catch {
        return false;
      }
    },
    encrypt: (value) => safeStorage.encryptString(String(value)).toString("base64"),
    decrypt: (value) => safeStorage.decryptString(Buffer.from(String(value), "base64"))
  };
}

async function resolveDataDir() {
  if (process.env.GATEWAY_DATA_DIR) return process.env.GATEWAY_DATA_DIR;

  const { migrateLegacyData } = await importModule("src/migrate.js");
  const result = migrateLegacyData({
    oldUserData: path.join(app.getPath("appData"), "JennyAI Local"),
    newUserData: app.getPath("userData"),
    logger: console
  });
  return result.dataDir;
}

/** Lê a preferência salva antes de o gateway terminar de subir. */
function readAutoUpdateEnabled() {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(dataDir, "profiles.json"), "utf8"));
    return parsed?.settings?.autoUpdate !== false;
  } catch {
    return true;
  }
}

/** Fecha o gateway uma única vez, inclusive durante a instalação da atualização. */
async function closeGateway() {
  if (!gateway) return;
  const instance = gateway;
  gateway = null;
  let timer = null;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(resolve, 4000);
    timer.unref?.();
  });
  try {
    await Promise.race([instance.close().catch(() => {}), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function disposeDesktopResources() {
  tray?.destroy();
  tray = null;
  updater?.dispose();
}

function registerUpdaterIpc() {
  if (updaterIpcRegistered) return;
  updaterIpcRegistered = true;
  const unavailable = () => ({
    supported: false,
    reason: "starting",
    status: "unsupported",
    currentVersion: app.getVersion()
  });
  ipcMain.handle("orbe:updater-status", () => updater?.snapshot() ?? unavailable());
  ipcMain.handle("orbe:updater-check", () => (
    updater ? updater.check({ manual: true }) : { ok: false, error: "starting", status: unavailable() }
  ));
  ipcMain.handle("orbe:updater-download", () => (
    updater ? updater.download() : { ok: false, error: "starting", status: unavailable() }
  ));
  ipcMain.handle("orbe:updater-install", () => (
    updater ? updater.install() : { ok: false, error: "starting", status: unavailable() }
  ));
  ipcMain.handle("orbe:updater-set-enabled", (_event, enabled) => (
    updater ? updater.setEnabled(enabled === true) : unavailable()
  ));
}

async function startGateway() {
  const { loadConfig } = await importModule("src/config.js");
  const { createGateway } = await importModule("src/server.js");

  dataDir = await resolveDataDir();
  process.env.GATEWAY_DATA_DIR = dataDir;

  const config = loadConfig(process.env, APP_ROOT);
  const { ensureGatewayToken } = await importModule("src/token.js");
  try {
    ensureGatewayToken({ dataDir, config, log: console });
  } catch (error) {
    console.warn(`[orbe] não consegui preparar o token local: ${error.message}`);
  }

  const host = config.host === "0.0.0.0" ? "127.0.0.1" : config.host;
  const urlHost = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  gatewayBaseUrl = `http://${urlHost}:${config.port}`;

  const instance = createGateway(config, {
    dataDir,
    secretCrypto: createSecretCrypto()
  });
  try {
    await new Promise((resolve, reject) => {
      instance.server.once("error", reject);
      instance.server.listen(config.port, config.host, resolve);
    });
    gateway = instance;
  } catch (error) {
    await instance.close().catch(() => {});
    if (error.code !== "EADDRINUSE") throw error;

    // Se já existe um gateway nesta porta, o painel pode usá-lo em vez de falhar.
    try {
      const health = await fetch(`${gatewayBaseUrl}/health`, { signal: AbortSignal.timeout(2500) });
      if (!health.ok) throw new Error(`HTTP ${health.status}`);
      const payload = await health.json();
      if (!payload?.version) throw new Error("resposta inesperada");
    } catch {
      throw new Error(
        `A porta ${config.port} já está em uso por outro programa. `
        + "Feche a outra instância do Orbe Studio ou altere a porta no config.json."
      );
    }

    // Reaproveita a pasta de dados do gateway que já está em execução.
    try {
      const statusResponse = await fetch(`${gatewayBaseUrl}/api/status`, {
        headers: { "x-orbe-ui": "1" },
        signal: AbortSignal.timeout(2500)
      });
      if (statusResponse.ok) {
        const status = await statusResponse.json();
        if (typeof status?.dataDir === "string" && status.dataDir) dataDir = status.dataDir;
      }
    } catch {
      // O painel continua funcionando; só o botão de abrir a pasta pode apontar para o padrão.
    }
  }

  ipcMain.handle("orbe:open-data-dir", async () => {
    fs.mkdirSync(dataDir, { recursive: true });
    return shell.openPath(dataDir);
  });

  ipcMain.handle("orbe:open-backup-folder", async () => {
    const dir = path.join(dataDir, "backups");
    fs.mkdirSync(dir, { recursive: true });
    return shell.openPath(dir);
  });

  ipcMain.handle("orbe:app-preferences", () => publicPreferences());
  ipcMain.handle("orbe:set-app-preferences", (_event, patch) => setAppPreferences(patch));

  ipcMain.on("orbe:set-theme", (event, theme) => {
    const window = BrowserWindow.fromWebContents(event.sender) ?? mainWindow;
    if (!window || window.isDestroyed()) return;
    const light = theme === "light";
    const color = light ? "#F5F1E8" : "#07080A";
    const symbolColor = light ? "#5F574A" : "#A7ADB5";
    try {
      window.setBackgroundColor(color);
      window.setTitleBarOverlay({ color, symbolColor, height: 44 });
    } catch {
      // Fora do Windows a sobreposição de título pode não existir.
    }
  });

  updater = createUpdaterController({
    dataDir,
    enabled: readAutoUpdateEnabled(),
    log: console,
    onBeforeInstall: closeGateway
  });
  registerUpdaterIpc();
}

function createWindow() {
  const saved = readWindowState();
  const window = new BrowserWindow({
    width: saved.width,
    height: saved.height,
    minWidth: 980,
    minHeight: 660,
    show: false,
    backgroundColor: "#07080A",
    title: "Orbe Studio",
    icon: path.join(__dirname, "assets/icon.png"),
    titleBarStyle: "hidden",
    titleBarOverlay: {
      color: "#07080A",
      symbolColor: "#A7ADB5",
      height: 44
    },
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });

  if (saved.maximized) window.maximize();

  const startHidden = process.argv.includes("--hidden");
  window.once("ready-to-show", () => {
    if (!startHidden) window.show();
  });
  window.on("close", (event) => {
    saveWindowState(window);
    if (!shuttingDown && preferences.closeToTray) {
      event.preventDefault();
      window.hide();
    }
  });
  window.on("show", () => updateTrayMenu());
  window.on("hide", () => updateTrayMenu());

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });

  window.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith(gatewayBaseUrl)) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
  });

  window.webContents.on("render-process-gone", (_event, details) => {
    if (details.reason === "clean-exit" || shuttingDown) return;
    dialog.showErrorBox("Orbe Studio", "A interface parou de responder. Abra o aplicativo novamente.");
  });

  window.loadURL(`${gatewayBaseUrl}/ui/`);
  return window;
}

app.whenReady().then(async () => {
  app.setAppUserModelId("com.duckguy594.orbestudio");
  // O gateway usa este locale para resolver "auto" no prompt de teste. No
  // Electron, getSystemLocale() reflete o Windows mesmo se o app for iniciado
  // com outro idioma; getLocale() fica como fallback.
  process.env.ORBE_SYSTEM_LOCALE = app.getSystemLocale?.() || app.getLocale();
  preferences = readPreferences(app.getPath("userData"));
  if (preferences.autoStart) applyAutoStart(true);
  createTray();
  try {
    await startGateway();
    mainWindow = createWindow();
    updater?.start();
  } catch (error) {
    dialog.showErrorBox("Orbe Studio não iniciou", error.message);
    app.quit();
  }
});

app.on("second-instance", () => {
  showWindow();
});

app.on("activate", () => {
  showWindow();
});

app.on("window-all-closed", () => {
  if (preferences.closeToTray && tray && !shuttingDown) return;
  app.quit();
});

app.on("before-quit", (event) => {
  if (shuttingDown) return;
  shuttingDown = true;
  if (!gateway) return;
  event.preventDefault();
  closeGateway().finally(() => {
    disposeDesktopResources();
    app.exit(0);
  });
});

app.on("will-quit", () => {
  disposeDesktopResources();
});

process.on("uncaughtException", (error) => {
  console.error("[orbe] erro inesperado:", error);
});

process.on("unhandledRejection", (error) => {
  console.error("[orbe] promise rejeitada:", error);
});
