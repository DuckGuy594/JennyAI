/**
 * Diagnóstico de assinatura de código. Não falha o build: sem certificado o
 * instalador continua válido, mas o Windows SmartScreen pode avisar.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const version = packageJson.version;
const cscLink = String(process.env.CSC_LINK ?? "").trim();
const cscPassword = String(process.env.CSC_KEY_PASSWORD ?? "").trim();

console.log(`[signing] Orbe Studio ${version}`);

if (!cscLink) {
  console.log("[signing] CSC_LINK não está definido: o instalador será gerado SEM assinatura.");
  console.log("[signing] O SmartScreen pode mostrar \"Windows protegeu o seu PC\".");
  console.log("[signing] Para assinar, defina CSC_LINK (caminho do .pfx ou base64) e CSC_KEY_PASSWORD.");
  console.log("[signing] Depois rode: npm run build:installer");
  console.log("[signing] SignPath (OV gratuito para OSS) assina no CI; veja SIGNING.md.");
  process.exit(0);
}

const looksLikeFile = !cscLink.startsWith("data:") && fs.existsSync(cscLink);
if (looksLikeFile) {
  const stat = fs.statSync(cscLink);
  console.log(`[signing] CSC_LINK aponta para ${path.basename(cscLink)} (${stat.size} bytes).`);
} else {
  console.log("[signing] CSC_LINK parece ser um valor base64/remoto; o electron-builder vai validar.");
}
console.log(`[signing] CSC_KEY_PASSWORD ${cscPassword ? "definida" : "vazia"}.`);

const installer = path.join(root, "dist", "installer", `Orbe-Studio-Setup-${version}-win-x64.exe`);
if (process.platform === "win32" && fs.existsSync(installer)) {
  try {
    const escaped = installer.replace(/'/g, "''");
    const status = execFileSync(
      "powershell",
      ["-NoProfile", "-Command", `(Get-AuthenticodeSignature '${escaped}').Status`],
      { encoding: "utf8", timeout: 30000 }
    ).trim();
    console.log(`[signing] assinatura do instalador atual: ${status || "desconhecida"}`);
  } catch (error) {
    console.log(`[signing] não consegui ler a assinatura do instalador: ${error.message}`);
  }
} else {
  console.log("[signing] nenhum instalador desta versão encontrado para verificar.");
}
