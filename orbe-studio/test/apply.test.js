import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { ProfileStore, SAVED_PROMPTS_LIMIT } from "../src/profiles.js";

const silentLog = { info() {}, warn() {}, error() {}, log() {} };

function makePack(overrides = {}) {
  return {
    id: "luna",
    name: "Luna",
    version: "1.0.0",
    author: "Orbe Tools",
    personas: [
      {
        id: "luna",
        name: "Luna",
        tagline: "Curiosa e afetuosa.",
        systemPrompt: "Você é Luna, uma companheira curiosa.",
        greeting: "Oi!"
      }
    ],
    prompts: [
      { id: "hello", title: "Primeira conversa", text: "Oi! Como você está?" },
      { id: "calm", title: "Conversa calma", text: "Vamos conversar sem pressa." }
    ],
    presets: [
      {
        id: "cozy",
        name: "Conversa calma",
        base: "balanced",
        overrides: { temperature: 0.7, numPredict: 160 }
      }
    ],
    ...overrides
  };
}

function setup(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "orbe-apply-"));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  return { dataDir, store: new ProfileStore(dataDir, silentLog) };
}

test("aplica persona, preset e prompts com snapshot para reverter", (t) => {
  const { store } = setup(t);
  const before = store.get("jenny");
  assert.equal(before.appliedPack, null);
  assert.deepEqual(before.savedPrompts, []);

  const updated = store.applyPack("jenny", makePack(), {
    personaId: "luna",
    presetId: "cozy",
    promptIds: ["hello", "calm"]
  });

  assert.equal(updated.tagline, "Curiosa e afetuosa.");
  assert.equal(updated.preset, "balanced");
  assert.equal(updated.overrides.temperature, 0.7);
  assert.equal(updated.overrides.numPredict, 160);
  assert.equal(updated.hasCustomPrompt, true);
  assert.equal(updated.savedPrompts.length, 2);
  assert.equal(updated.savedPrompts[0].id, "hello");
  assert.equal(updated.appliedPack.packId, "luna");
  assert.equal(updated.appliedPack.packName, "Luna");
  assert.equal(updated.appliedPack.personaName, "Luna");
  assert.equal(updated.appliedPack.presetName, "Conversa calma");
  assert.equal(updated.appliedPack.promptCount, 2);
  assert.equal(updated.appliedPack.canRevert, true);
  assert.equal(Object.hasOwn(updated, "customPrompt"), false);
  assert.equal(Object.hasOwn(updated.appliedPack, "previous"), false);
  assert.equal(store.promptFor("jenny"), "Você é Luna, uma companheira curiosa.");
  assert.equal(store.agentForTest("jenny").systemPrompt, "Você é Luna, uma companheira curiosa.");

  const agent = {
    id: "npc-1",
    name: "Jenny",
    shortName: "Jenny",
    systemPrompt: "Prompt original do jogo.",
    commands: []
  };
  store.applyToAgent(agent);
  assert.equal(agent.profileId, "jenny");
  assert.equal(agent.systemPrompt, "Você é Luna, uma companheira curiosa.");
  assert.equal(store.promptFor("jenny"), "Você é Luna, uma companheira curiosa.");

  const reverted = store.revertPack("jenny");
  assert.equal(reverted.tagline, "Curiosa, brincalhona e afetuosa.");
  assert.equal(reverted.preset, "balanced");
  assert.deepEqual(reverted.overrides, {});
  assert.deepEqual(reverted.savedPrompts, []);
  assert.equal(reverted.appliedPack, null);
  assert.equal(store.promptFor("jenny"), "Prompt original do jogo.");
  assert.equal(store.agentForTest("jenny").systemPrompt, "Prompt original do jogo.");
  assert.throws(
    () => store.revertPack("jenny"),
    (error) => error.status === 409 && /nenhum pacote/i.test(error.message)
  );
});

test("segunda aplicação mantém o snapshot original e persiste no disco", (t) => {
  const { dataDir, store } = setup(t);
  const baselineTagline = store.get("jenny").tagline;

  store.applyPack("jenny", makePack(), {
    personaId: "luna",
    presetId: "cozy",
    promptIds: ["hello"]
  });

  const secondPack = makePack({
    id: "mira",
    name: "Mira",
    version: "2.0.0",
    personas: [
      {
        id: "mira",
        name: "Mira",
        tagline: "Calma e atenta.",
        systemPrompt: "Você é Mira, uma companheira calma.",
        greeting: "Oi."
      }
    ],
    prompts: [],
    presets: [
      {
        id: "evening",
        name: "Noite tranquila",
        base: "immersive",
        overrides: { temperature: 0.9 }
      }
    ]
  });

  const second = store.applyPack("jenny", secondPack, {
    personaId: "mira",
    presetId: "evening"
  });
  assert.equal(second.appliedPack.packId, "mira");
  assert.equal(second.preset, "immersive");
  assert.equal(second.overrides.temperature, 0.9);
  assert.equal(second.tagline, "Calma e atenta.");
  assert.equal(second.appliedPack.promptCount, 0);
  // Sem seleção de prompts, as sugestões anteriores continuam.
  assert.equal(second.savedPrompts.length, 1);

  const reloaded = new ProfileStore(dataDir, silentLog);
  const persisted = reloaded.get("jenny");
  assert.equal(persisted.appliedPack.packId, "mira");
  assert.equal(persisted.savedPrompts[0].id, "hello");
  assert.equal(persisted.tagline, "Calma e atenta.");

  const reverted = reloaded.revertPack("jenny");
  assert.equal(reverted.tagline, baselineTagline);
  assert.equal(reverted.preset, "balanced");
  assert.deepEqual(reverted.overrides, {});
  assert.deepEqual(reverted.savedPrompts, []);
  assert.equal(reverted.appliedPack, null);
});

test("limita prompts guardados e valida seleções do pacote", (t) => {
  const { store } = setup(t);
  const manyPrompts = Array.from({ length: SAVED_PROMPTS_LIMIT + 4 }, (_, index) => ({
    id: `prompt-${index + 1}`,
    title: `Prompt ${index + 1}`,
    text: `Texto do prompt ${index + 1}.`
  }));
  const pack = makePack({ prompts: manyPrompts });
  const applied = store.applyPack("jenny", pack, {
    personaId: "luna",
    promptIds: manyPrompts.map((prompt) => prompt.id)
  });
  assert.equal(applied.savedPrompts.length, SAVED_PROMPTS_LIMIT);
  assert.equal(applied.appliedPack.promptCount, SAVED_PROMPTS_LIMIT);

  assert.throws(
    () => store.applyPack("jenny", makePack(), { personaId: "inexistente" }),
    (error) => error.status === 400 && /persona/i.test(error.message)
  );
  assert.throws(
    () => store.applyPack("jenny", makePack(), { presetId: "inexistente" }),
    (error) => error.status === 400 && /preset/i.test(error.message)
  );
  assert.throws(
    () => store.applyPack("jenny", makePack(), {}),
    (error) => error.status === 400 && /escolha/i.test(error.message)
  );
  assert.equal(store.applyPack("desconhecido", makePack(), { personaId: "luna" }), null);
});
