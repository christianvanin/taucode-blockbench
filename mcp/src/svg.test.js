// SPDX-License-Identifier: GPL-3.0-only
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { exportSvg } from "./lib/svg.js";

const cube = (name, z) => ({ uuid: name, name, from: [0, 0, z], to: [4, 4, z + 1] });
const model = { elements: [cube("occluded", 0), cube("visible", 2)] };
test("exclusive creation and extension check", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bb-svg-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const outputPath = path.join(dir, "test.svg");
  assert.throws(() => exportSvg(model, { outputPath: outputPath + ".bad" }));
  exportSvg(model, { outputPath, size: 128 });
  assert.throws(() => exportSvg(model, { outputPath, size: 128 }), { code: "EEXIST" });
});
import { renderSvg } from "./lib/svg.js";
test("orthographic depth, edges and safe markup", () => {
  const front = renderSvg(model, { view: "front", style: "line" });
  assert.match(front, /visible/);
  assert.doesNotMatch(front, /occluded|<image|data:/);
  assert.equal(front.match(/<path/g).length, 4);
  assert.match(renderSvg(model, { view: "back" }), /occluded/);
  assert.doesNotMatch(renderSvg({ elements: [cube('"><script>', 0)] }), /<script/);
  assert.throws(() => renderSvg(model, { size: 1 }));
  assert.throws(() => renderSvg(model, { view: "invalid" }));
});
test("partial occlusion and hidden groups", () => {
  const data = { elements: [cube("rear", 0), { ...cube("front", 2), from: [2, 0, 2] }] };
  const svg = renderSvg(data, { view: "front", size: 200, style: "flat" });
  assert.match(svg, /rear/);
  assert.match(svg, /front/);
  assert.doesNotMatch(svg.split("</g>")[0], /190,/);
  data.outliner = [{ visibility: false, children: ["rear"] }];
  assert.doesNotMatch(renderSvg(data), /rear/);
});
