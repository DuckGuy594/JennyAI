import path from "node:path";

import { loadConfig } from "./config.js";
import { createGateway, GATEWAY_VERSION } from "./server.js";
import { ensureGatewayToken } from "./token.js";

let config;
try {
  config = loadConfig();
} catch (error) {
  console.error(`[gateway] configuração inválida: ${error.message}`);
  process.exit(1);
}

try {
  ensureGatewayToken({
    dataDir: path.resolve(config.dataDir ?? "data"),
    config,
    log: console
  });
} catch (error) {
  console.warn(`[gateway] não consegui preparar o token local: ${error.message}`);
}

let gateway;
try {
  gateway = createGateway(config);
} catch (error) {
  console.error(`[gateway] não consegui iniciar: ${error.message}`);
  process.exit(1);
}

gateway.server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(`[gateway] a porta ${config.port} já está em uso. Feche o outro programa ou mude "port" no config.json.`);
  } else {
    console.error(`[gateway] erro no servidor: ${error.message}`);
  }
  process.exit(1);
});

gateway.server.listen(config.port, config.host, () => {
  const local = config.host === "127.0.0.1" || config.host === "localhost";
  console.log(`[gateway] Orbe Studio Gateway ${GATEWAY_VERSION}`);
  console.log(`[gateway] ouvindo em http://${config.host}:${config.port}/v1`);
  console.log(`[gateway] LLM: ${config.llm.mode}${config.llm.mode === "ollama" ? ` (${config.llm.model})` : ""}`);
  console.log(`[gateway] token: ${config.token ? "configurado" : "desativado"}`);
  console.log(`[gateway] no JennyAI, use baseUrl "http://${local ? "127.0.0.1" : config.host}:${config.port}/v1"`);
  if (!local && !config.token) {
    console.log("[gateway] AVISO: o servidor está acessível fora desta máquina e sem token. Use apenas em rede confiável.");
  }
  console.log("[gateway] Ctrl+C para encerrar.");
});

let closing = false;
async function shutdown(signal) {
  if (closing) return;
  closing = true;
  console.log(`\n[gateway] encerrando (${signal})...`);
  await gateway.close();
  process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
