// SPDX-License-Identifier: GPL-3.0-only
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { exportPng } from "./lib/png.js";

const cube = (name, z) => ({ uuid: name, name, from: [0, 0, z], to: [4, 4, z + 1] });
const model = { elements: [cube("occluded", 0), cube("visible", 2)] };
test("exclusive creation and extension check", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bb-png-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const outputPath = path.join(dir, "test.png");
  assert.throws(() => exportPng(model, { outputPath: outputPath + ".bad" }));
  exportPng(model, { outputPath, size: 128 });
  assert.throws(() => exportPng(model, { outputPath, size: 128 }), { code: "EEXIST" });
});
import { PNG } from "pngjs";
import { renderPng, renderOfflineViewport, renderOfflineViewportPerElement } from "./lib/png.js";
test("transparent, white and orthographic views", () => {
  for (const view of ["three-quarter", "front", "back", "left", "right", "top", "bottom"]) {
    const p = PNG.sync.read(renderPng(model, { size: 128, view }));
    assert.equal(p.width, 128);
    assert.equal(p.height, 128);
    assert.equal(p.data[3], 0);
    assert(p.data.includes(255));
  }
  assert.equal(PNG.sync.read(renderPng(model, { size: 128, white: true })).data[3], 255);
  assert.throws(() => renderPng(model, { size: 0 }));
});
test("depth and alpha cutoff are independent of draw order", () => {
  const tex = (rgb) => ({
    source:
      "data:image/png;base64," +
      PNG.sync.write({ width: 1, height: 1, data: Buffer.from(rgb) }).toString("base64"),
  });
  const elements = model.elements.map((e, i) => ({
    ...e,
    faces: { south: { texture: i, uv: [0, 0, 1, 1] } },
  }));
  const textures = [tex([255, 0, 0, 255]), tex([0, 255, 0, 255])];
  const center = () =>
    PNG.sync
      .read(renderPng({ elements, textures }, { view: "front", size: 128 }))
      .data.subarray(33024, 33028);
  assert(center()[1] > 0);
  elements.reverse();
  assert(center()[1] > 0);
  textures[1] = tex([0, 0, 0, 0]);
  assert(center()[0] > 0);
});

test("semi-transparent glass blends over interior geometry independent of draw order", () => {
  const tex = (rgba) => ({
    source:
      "data:image/png;base64," +
      PNG.sync.write({ width: 1, height: 1, data: Buffer.from(rgba) }).toString("base64"),
  });
  const elements = [
    { ...cube("interior", 0), faces: { south: { texture: 0, uv: [0, 0, 1, 1] } } },
    { ...cube("glass", 2), faces: { south: { texture: 1, uv: [0, 0, 1, 1] } } },
  ];
  const textures = [tex([255, 0, 0, 255]), tex([0, 180, 255, 110])];
  const sampleCenter = (els) =>
    Array.from(
      PNG.sync
        .read(renderPng({ elements: els, textures }, { view: "front", size: 128 }))
        .data.subarray(33024, 33028),
    );
  const forward = sampleCenter(elements);
  const reversed = sampleCenter([...elements].reverse());
  // Both red interior AND blue/green glass must be visible (blended), identical regardless of draw order.
  assert.deepEqual(forward, reversed);
  assert(forward[0] > 40, `expected red interior visible through glass, got ${forward}`);
  assert(forward[2] > 40, `expected blue glass tint visible, got ${forward}`);
  assert.equal(forward[3], 255);

  // Standalone semi-transparent glass over transparent background keeps partial alpha.
  const glassOnly = sampleCenter([elements[1]]);
  assert(glassOnly[3] > 80 && glassOnly[3] < 200, `expected partial alpha, got ${glassOnly[3]}`);
});

test("offline 8-direction composite render, isolate, and perElement work without viewer bridge", (t) => {
  const m = {
    elements: [
      { uuid: "e1", name: "body", from: [0, 0, 0], to: [4, 4, 4] },
      { uuid: "e2", name: "cap", from: [0, 4, 0], to: [4, 6, 4] },
    ],
    outliner: [
      { uuid: "g1", name: "body_group", children: ["e1"] },
      { uuid: "g2", name: "cap_group", children: ["e2"] },
    ],
  };
  const all = renderOfflineViewport(m, { angle: "all", cellSize: 128 });
  t.after(() => fs.rmSync(all.savedPath, { force: true }));
  assert.equal(all.renderer, "offline-png");
  assert.equal(all.width, 512);
  assert.equal(all.height, 256);
  assert.deepEqual(all.availableParts, ["body_group", "cap_group"]);

  const per = renderOfflineViewportPerElement(m, { cellSize: 128 });
  t.after(() => {
    fs.rmSync(per.full.savedPath, { force: true });
    for (const p of per.parts) fs.rmSync(p.capture.savedPath, { force: true });
  });
  assert.equal(per.parts.length, 2);
  assert.equal(per.parts[0].name, "body_group");
  assert.equal(per.parts[1].name, "cap_group");

  // Test close-up focus, zoom, exclude, multi-isolate, and custom yaw/pitch
  const closeup = renderOfflineViewport(m, {
    focus: "cap_group",
    zoom: 1.5,
    exclude: "body_group",
    yaw: 135,
    pitch: 25,
    cellSize: 256,
  });
  t.after(() => fs.rmSync(closeup.savedPath, { force: true }));
  assert.equal(closeup.angle, "custom");
  assert.equal(closeup.width, 256);
  assert.equal(closeup.height, 256);

  const multiIso = renderOfflineViewport(m, {
    isolate: ["body_group", "cap_group"],
    angle: "front",
    cellSize: 256,
  });
  t.after(() => fs.rmSync(multiIso.savedPath, { force: true }));
  assert.equal(multiIso.angle, "front");
  assert.equal(multiIso.width, 256);
});
