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
import { renderPng } from "./lib/png.js";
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
