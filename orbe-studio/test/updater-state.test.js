import test from "node:test";
import assert from "node:assert/strict";

import {
  releaseNotesText,
  updateErrorText,
  updaterAvailability
} from "../app/updater-state.cjs";

test("auto-update só fica disponível no instalador NSIS empacotado", () => {
  assert.deepEqual(
    updaterAvailability({ isPackaged: true, platform: "win32", hasUpdateConfig: true }),
    { supported: true, reason: "" }
  );
  assert.deepEqual(
    updaterAvailability({ isPackaged: false, platform: "win32", hasUpdateConfig: true }),
    { supported: false, reason: "dev" }
  );
  assert.deepEqual(
    updaterAvailability({ isPackaged: true, platform: "win32", portable: true, hasUpdateConfig: true }),
    { supported: false, reason: "portable" }
  );
  assert.deepEqual(
    updaterAvailability({ isPackaged: true, platform: "win32", hasUpdateConfig: false }),
    { supported: false, reason: "portable" }
  );
  assert.deepEqual(
    updaterAvailability({ isPackaged: true, platform: "linux", hasUpdateConfig: true }),
    { supported: false, reason: "platform" }
  );
});

test("notas da versão aceitam texto ou lista e são limitadas", () => {
  assert.equal(releaseNotesText({ releaseNotes: "  Olá\r\nmundo  " }), "Olá\nmundo");
  assert.equal(
    releaseNotesText({ releaseNotes: [{ version: "1.0.0", note: "Primeira" }, "Extra"] }),
    "v1.0.0\nPrimeira\n\nExtra"
  );
  assert.equal(releaseNotesText({ releaseNotes: null }), "");
  assert.equal(releaseNotesText({ releaseNotes: "x".repeat(40) }, 10).length, 10);
});

test("erros do updater viram texto curto e seguro", () => {
  assert.equal(updateErrorText(new Error("  falha\n\n de rede  ")), "falha de rede");
  assert.equal(updateErrorText("sem conexão"), "sem conexão");
  assert.equal(updateErrorText(null), "");
  assert.equal(updateErrorText({}), "erro desconhecido");
});
