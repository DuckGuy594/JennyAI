/* Utilitário de desenvolvimento: inicia o gateway e captura screenshots da UI.
 * Uso: npx electron scripts/capture.cjs
 */
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const APP_ROOT = path.join(__dirname, "..");
const OUT_DIR = process.env.JENNYAI_SCREENSHOT_DIR || path.join(os.tmpdir(), "jennyai-shots");
const WAIT_MS = 12000;
const LANGUAGE = (process.env.JENNYAI_CAPTURE_LANG || "pt_br").toLowerCase();
const SHOT_PREFIX = LANGUAGE === "pt_br" ? "" : `${LANGUAGE}-`;

app.commandLine.appendSwitch("force-device-scale-factor", "1");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const { loadConfig } = await import(pathToFileURL(path.join(APP_ROOT, "src/config.js")).href);
  const { createGateway } = await import(pathToFileURL(path.join(APP_ROOT, "src/server.js")).href);

  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "jennyai-shot-data-"));
  const fakeOllama = http.createServer((req, res) => {
    if (req.url !== "/api/tags") {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      models: [
        {
          name: "qwen2.5:7b",
          size: 4661224676,
          modified_at: "2026-01-20T12:00:00Z",
          details: { parameter_size: "7.6B", quantization_level: "Q4_K_M", family: "qwen2" }
        },
        {
          name: "qwen2.5:3b",
          size: 1926012928,
          modified_at: "2026-01-18T12:00:00Z",
          details: { parameter_size: "3.1B", quantization_level: "Q4_K_M", family: "qwen2" }
        },
        {
          name: "llama3.1:8b",
          size: 4929757000,
          modified_at: "2026-01-15T12:00:00Z",
          details: { parameter_size: "8.0B", quantization_level: "Q4_0", family: "llama" }
        }
      ]
    }));
  });
  await new Promise((resolve, reject) => {
    fakeOllama.once("error", reject);
    fakeOllama.listen(0, "127.0.0.1", resolve);
  });
  const fakeOllamaUrl = `http://127.0.0.1:${fakeOllama.address().port}`;

  const config = loadConfig(process.env, APP_ROOT);
  config.host = "127.0.0.1";
  config.port = 0;
  config.llm.mode = "mock";
  config.llm.ollamaUrl = fakeOllamaUrl;

  const gateway = createGateway(config, { dataDir, log: { info() {}, warn() {}, error() {} } });
  await new Promise((resolve, reject) => {
    gateway.server.once("error", reject);
    gateway.server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = gateway.server.address();

  const settingsResponse = await fetch(`http://127.0.0.1:${port}/api/settings`, {
    method: "PUT",
    headers: { "content-type": "application/json", "x-orbe-ui": "1" },
    body: JSON.stringify({
      // O utilitário de captura não é uma sessão real de uso: evita o aviso
      // 18+ bloqueando as telas documentadas.
      ageNoticeAccepted: true,
      ageNoticeVersion: 1,
      ...(LANGUAGE !== "pt_br" ? { language: LANGUAGE } : {})
    })
  });
  if (!settingsResponse.ok) throw new Error("não consegui preparar as configurações da captura");

  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    show: false,
    backgroundColor: "#07080A",
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#07080A", symbolColor: "#A7ADB5", height: 44 },
    webPreferences: {
      preload: path.join(APP_ROOT, "app/preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  });

  const errors = [];
  window.webContents.on("render-process-gone", (_event, details) => {
    errors.push(`render-process-gone: ${details.reason}`);
  });

  async function evaluate(expression) {
    return window.webContents.executeJavaScript(expression, true);
  }

  async function waitFor(expression, label = expression) {
    const started = Date.now();
    while (Date.now() - started < WAIT_MS) {
      const value = await evaluate(`Boolean(${expression})`).catch(() => false);
      if (value) return;
      await sleep(150);
    }
    throw new Error(`tempo esgotado esperando: ${label}`);
  }

  async function shot(name) {
    await sleep(450);
    const image = await window.webContents.capturePage();
    const file = path.join(OUT_DIR, `${SHOT_PREFIX}${name}.png`);
    fs.writeFileSync(file, image.toPNG());
    console.log(`[capture] ${file}`);
  }

  async function go(page) {
    await evaluate(`document.querySelector('.nav-item[data-page="${page}"]').click()`);
    await sleep(500);
  }

  try {
    await window.loadURL(`http://127.0.0.1:${port}/ui/`);
    await waitFor(`document.querySelector('.hero')`, "painel carregado");
    await waitFor(`document.querySelector('#sidebar-status .dot.ok, #sidebar-status .dot.warn')`, "gateway conectado");
    await waitFor(`document.body.classList.contains('electron')`, "modo electron");
    window.showInactive();
    await sleep(700);
    await shot("01-dashboard");

    await go("agents");
    await shot("02-agents");

    await evaluate(`document.querySelector('.agent-card [data-action="edit-agent"]').click()`);
    await waitFor(`document.querySelector('#modal[open] #agent-form')`, "modal do agente");
    await shot("03-agent-modal");
    await evaluate(`document.querySelector('#modal [data-action="close-modal"]').click()`);
    await waitFor(`!document.querySelector('#modal[open]')`, "modal do agente fechado");
    await sleep(250);

    await go("models");
    await shot("04-models");
    if (await evaluate(`Boolean(document.querySelector('.model-row [data-action="assign-model"]'))`)) {
      await evaluate(`document.querySelector('.model-row [data-action="assign-model"]').click()`);
      await waitFor(`document.querySelector('#modal[open] #assign-form')`, "modal de atribuição de modelo");
      await shot("04b-model-assign");
      await evaluate(`document.querySelector('#modal [data-action="close-modal"]').click()`);
      await waitFor(`!document.querySelector('#modal[open]')`, "modal de modelo fechado");
      await sleep(250);
    }

    await go("library");
    await waitFor(`document.querySelector('.library-card')`, "biblioteca de modelos");
    await shot("05-library");
    await evaluate(`document.querySelector('.main').scrollTo(0, document.querySelector('.main').scrollHeight)`);
    await shot("05c-library-presets");
    // Exercita o fluxo real de aplicar e restaurar um preset pela biblioteca.
    await evaluate(`document.querySelector('.preset-card [data-action="apply-library-preset"][data-preset="leve"]').click()`);
    await waitFor(`document.querySelector('.preset-card [data-preset="leve"]')?.disabled`, "preset Leve aplicado");
    await shot("05d-library-preset-applied");
    await evaluate(`document.querySelector('.preset-card [data-action="apply-library-preset"][data-preset="equilibrado"]').click()`);
    await waitFor(`document.querySelector('.preset-card [data-preset="equilibrado"]')?.disabled`, "preset Equilibrado restaurado");
    await waitFor(`!document.querySelector('#toast.show')`, "toast da biblioteca oculto");

    await go("power");
    await shot("05b-power");
    await evaluate(`document.querySelector('.preset-card input[value="immersive"]').click()`);
    await shot("05b-power-immersive");

    await go("chat");
    await waitFor(`document.querySelector('#chat-messages')`, "painel de conversa");
    await waitFor(`document.querySelector('.chat-empty')`, "estado vazio da conversa");
    await evaluate(`(() => {
      const input = document.querySelector('#chat-input');
      input.value = 'Oi, Jenny! Como você está hoje?';
      input.closest('form').requestSubmit();
    })()`);
    await waitFor(`!document.querySelector('#chat-send')?.disabled && document.querySelector('.message .bubble')`, "resposta do chat");
    await shot("06-chat");

    await go("settings");
    await shot("07-settings");

    console.log(`[capture] screenshots em ${OUT_DIR}`);
    if (errors.length) {
      console.log("[capture] avisos:");
      for (const message of errors) console.log(`  - ${message}`);
    }
  } finally {
    window.destroy();
    await gateway.close().catch(() => {});
    await new Promise((resolve) => fakeOllama.close(resolve));
    fs.rmSync(dataDir, { recursive: true, force: true });
    app.quit();
  }
}

app.whenReady().then(() => {
  main().catch((error) => {
    console.error("[capture] falhou:", error);
    app.exit(1);
  });
});
