// SPDX-License-Identifier: GPL-3.0-only
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const htmlTool = {
  name: "bb_export_html",
  description:
    "Export a self-contained WebGL2 assembly viewer to a new HTML file. Includes extractable model and texture data. Use trusted models with embedded PNGs.",
  inputSchema: {
    type: "object",
    properties: { filePath: { type: "string" }, outputPath: { type: "string" } },
    required: ["filePath", "outputPath"],
    additionalProperties: false,
  },
};

// Both the packaged mcp/server.cjs and the ESM source load the extension's own assets.
const viewer =
  typeof __dirname === "string"
    ? path.resolve(__dirname, "../viewer")
    : fileURLToPath(new URL("../../../viewer/", import.meta.url));
const asset = (name) => fs.readFileSync(path.join(viewer, name), "utf8");
function script(name) {
  const code = asset(name);
  if (/<\/script/i.test(code)) throw Error("Unexpected closing script tag in " + name);
  return code;
}
export function exportHtml(data, { outputPath }) {
  if (!/\.html$/i.test(outputPath)) throw Error("Expected .html output");
  if (!data.elements?.length) throw Error("No model elements");
  const model = {};
  for (const key of ["name", "elements", "outliner", "resolution", "groups", "animations", "meta"])
    model[key] = data[key];
  model.textures = (data.textures || []).map((t) => {
    if (!/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(t.source))
      throw Error("Embed PNG textures before export");
    const { path, relative_path, folder, ...texture } = t;
    return texture;
  });
  const payload = Buffer.from(JSON.stringify({ model, title: model.name || "Assembly viewer" })).toString(
    "base64",
  );
  const html = asset("offline.html")
    .replace("MODEL64", () => payload)
    .replace("/*THREE*/", () => script("vendor/three.bundle.js"))
    .replace("/*LOADER*/", () => script("bbmodel-loader.js"));
  fs.writeFileSync(outputPath, html, { flag: "wx" });
  return { outputPath, bytes: Buffer.byteLength(html) };
}
