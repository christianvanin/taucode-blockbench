// SPDX-License-Identifier: GPL-3.0-only
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { exportHtml } from "./lib/html.js";

const cube = (name, z) => ({ uuid: name, name, from: [0, 0, z], to: [4, 4, z + 1] });
const model = { elements: [cube("occluded", 0), cube("visible", 2)] };
test("exclusive creation and extension check", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bb-html-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const outputPath = path.join(dir, "test.html");
  assert.throws(() => exportHtml(model, { outputPath: outputPath + ".bad" }));
  exportHtml(model, { outputPath, size: 128 });
  assert.throws(() => exportHtml(model, { outputPath, size: 128 }), { code: "EEXIST" });
});
test("embedded data, no external scripts, no literal model markup", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bb-viewer-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const outputPath = path.join(dir, "viewer.html");
  assert.throws(() =>
    exportHtml({ ...model, textures: [{ source: "https://invalid.example/test.png" }] }, { outputPath }),
  );
  const name = "</script><script>untrusted()</script>";
  exportHtml({ ...model, name }, { outputPath });
  const html = fs.readFileSync(outputPath, "utf8");
  assert(!html.includes(name));
  assert.doesNotMatch(html, /MODEL64|<script\s+src=|\/\*THREE\*\/|\/\*LOADER\*\//i);
  assert.match(html, /connect-src 'none'/);
  const payload = html.match(/atob\(\s*['"]([A-Za-z0-9+/=]+)['"]/);
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  const viewer = scripts.at(-1)[1];
  // Parse the generated application without running any embedded scripts.
  assert.doesNotThrow(() => new Function(viewer));
  assert.doesNotMatch(viewer, /\.transparent\s*=\s*false|\.alphaTest\s*=\s*0\s*;/);
  assert.equal(JSON.parse(Buffer.from(payload[1], "base64")).model.name, name);
});
