/* Gera app/ui/vendor/viewer.js.
 * Uso: npm run build:viewer
 *
 * O bundle é ESM e inclui three.js, three-blockbench (MIT) e os addons
 * GLTFLoader/GLTFExporter/OrbitControls. O app não carrega nada de CDN.
 */
const fs = require("node:fs");
const path = require("node:path");
const { build } = require("esbuild");

const ROOT = path.join(__dirname, "..");
const OUTFILE = path.join(ROOT, "app", "ui", "vendor", "viewer.js");

async function main() {
  fs.mkdirSync(path.dirname(OUTFILE), { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, "app", "ui", "viewer-entry.js")],
    bundle: true,
    format: "esm",
    outfile: OUTFILE,
    minify: true,
    sourcemap: false,
    target: ["chrome120"],
    legalComments: "eof",
    logLevel: "info"
  });
  const bytes = fs.statSync(OUTFILE).size;
  console.log(`[viewer] ${path.relative(ROOT, OUTFILE)} — ${bytes} bytes`);
}

main().catch((error) => {
  console.error("[viewer] falhou:", error);
  process.exitCode = 1;
});
