// SPDX-License-Identifier: GPL-3.0-only
import fs from "node:fs";
import { PNG } from "pngjs";
import { project, projectionOptions, edge, sample } from "./projection.js";

export const pngTool = {
  name: "bb_export_png",
  description:
    "Render a static orthographic PNG with embedded textures, without a viewer. Default transparent 1600 px. Choose a new output path.",
  inputSchema: {
    type: "object",
    properties: projectionOptions,
    required: ["filePath", "outputPath"],
    additionalProperties: false,
  },
};

export function renderPng(model, args = {}) {
  const { size = 1600, white = false } = args;
  const triangles = project(model, args);
  const image = new PNG({ width: size, height: size });
  image.data.fill(white ? 255 : 0);
  const depth = new Float64Array(size * size).fill(-Infinity);
  let work = 0;
  for (const f of triangles) {
    const [a, b, c] = f.points,
      area = edge(a, b, c);
    const xmin = Math.ceil(f.left - 0.5),
      xmax = Math.floor(f.right - 0.5);
    const ymin = Math.ceil(f.top - 0.5),
      ymax = Math.floor(f.bottom - 0.5);
    work += (xmax - xmin + 1) * (ymax - ymin + 1);
    if (work > 250000000) throw Error("Reduce size or geometric complexity");
    for (let y = ymin; y <= ymax; y++)
      for (let x = xmin; x <= xmax; x++) {
        const p = [x + 0.5, y + 0.5];
        const u = edge(b, c, p) / area,
          v = edge(c, a, p) / area,
          w = 1 - u - v;
        if (Math.min(u, v, w) < -1e-9) continue;
        const index = y * size + x;
        const z = u * a[2] + v * b[2] + w * c[2];
        if (z <= depth[index]) continue;
        const color = sample(f.tex, u * a[3] + v * b[3] + w * c[3], u * a[4] + v * b[4] + w * c[4]);
        if (color[3] < 128) continue;
        depth[index] = z;
        for (let i = 0; i < 3; i++) image.data[index * 4 + i] = Math.round(f.light * color[i]);
        image.data[index * 4 + 3] = 255;
      }
  }
  return PNG.sync.write(image);
}
export function exportPng(model, args) {
  if (!/\.png$/i.test(args.outputPath)) throw Error("Expected .png output");
  const bytes = renderPng(model, args);
  fs.writeFileSync(args.outputPath, bytes, { flag: "wx" });
  return { outputPath: args.outputPath, bytes: bytes.length };
}
