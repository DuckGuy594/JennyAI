import test from "node:test";
import assert from "node:assert/strict";

import {
  buildBoneTree,
  collectKeyframes,
  formatTimelineTime,
  rulerTicks,
  turntableFrameCount
} from "../app/ui/viewer-model.js";

test("hierarquia de bones mantém raízes, filhos e órfãos", () => {
  const tree = buildBoneTree([
    { id: "root", name: "Root", parentId: null },
    { id: "arm", name: "Arm", parentId: "root" },
    { id: "hand", name: "Hand", parentId: "arm" },
    { id: "orphan", name: "Orphan", parentId: "missing" }
  ]);
  assert.equal(tree.length, 2);
  assert.equal(tree[0].name, "Root");
  assert.equal(tree[0].children[0].name, "Arm");
  assert.equal(tree[0].children[0].children[0].name, "Hand");
  assert.equal(tree[1].name, "Orphan");
});

test("hierarquia de bones não perde um ciclo fechado", () => {
  const tree = buildBoneTree([
    { id: "a", name: "A", parentId: "b" },
    { id: "b", name: "B", parentId: "a" }
  ]);
  assert.equal(tree.length, 1);
  assert.ok(tree[0].id === "a" || tree[0].id === "b");
  assert.equal(tree[0].children.length, 1);
});

test("timeline coleta keyframes únicos e ordenados", () => {
  const clip = {
    tracks: [
      { times: [0, 0.5, 1.5] },
      { times: new Float32Array([0.5, 2, 1.5]) },
      { times: [-1, Number.NaN, 3] }
    ]
  };
  assert.deepEqual(collectKeyframes(clip), [0, 0.5, 1.5, 2, 3]);
  assert.equal(formatTimelineTime(1.234), "1.23 s");
  assert.equal(formatTimelineTime(-1), "0.00 s");
});

test("régua usa uma marca por unidade e limita modelos grandes", () => {
  const ticks = rulerTicks(-2, 9);
  assert.equal(ticks[0].value, -2);
  assert.equal(ticks.at(-1).value, 9);
  assert.equal(ticks.filter((tick) => tick.major).length, 3);
  const large = rulerTicks(0, 1000, { maxTicks: 20 });
  assert.ok(large.length <= 23);
  assert.ok(large[1].value - large[0].value > 1);
});

test("turntable calcula quadros com limites seguros", () => {
  assert.equal(turntableFrameCount(4, 12), 48);
  assert.equal(turntableFrameCount(0, 12), 2);
  assert.equal(turntableFrameCount(999, 60), 600);
});
