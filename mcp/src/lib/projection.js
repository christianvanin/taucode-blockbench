// SPDX-License-Identifier: GPL-3.0-only
import { PNG } from "pngjs";
import { buildSceneGraph, computeWorldMatrices, transformPoint } from "./model-exporter.js";

const views = {
  front: [0, 0, 1],
  back: [0, 0, -1],
  left: [-1, 0, 0],
  right: [1, 0, 0],
  top: [0, 1, 0],
  bottom: [0, -1, 0],
  "three-quarter": [1, 0.82, 1.5],
};
const dot = (a, b) => a.reduce((n, x, i) => n + x * b[i], 0);
const unit = (a) => a.map((x) => x / Math.hypot(...a));
const cross = ([x, y, z], [i, j, k]) => [y * k - z * j, z * i - x * k, x * j - y * i];
export const edge = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);

export const projectionOptions = {
  filePath: { type: "string" },
  outputPath: { type: "string" },
  view: { type: "string", enum: Object.keys(views) },
  size: { type: "integer", minimum: 128, maximum: 4096 },
  white: { type: "boolean" },
};

// Keep hidden descendants out of the scene builder's unplaced-element fallback.
function visible(data) {
  const hidden = new Set();
  const groups = new Map((data.groups || []).map((g) => [g.uuid, g]));
  function walk(item, off = false) {
    if (typeof item === "string") {
      if (off) hidden.add(item);
      return;
    }
    if (!item) return;
    for (const c of item.children || [])
      walk(c, off || item.visibility === false || groups.get(item.uuid)?.visibility === false);
  }
  for (const item of data.outliner || []) walk(item);
  return {
    ...data,
    elements: data.elements.filter((e) => !hidden.has(e.uuid) && ["cube", "mesh"].includes(e.type || "cube")),
  };
}

function textures(list) {
  let pixels = 0;
  return list.map((t) => {
    if (!t.source?.startsWith("data:image/png;base64,")) throw Error("Embed PNG textures before export");
    const buf = Buffer.from(t.source.split(",")[1], "base64");
    pixels += buf.readUInt32BE(16) * buf.readUInt32BE(20);
    if (pixels > 16000000) throw Error("Texture budget exceeded");
    return PNG.sync.read(buf);
  });
}
export function sample(tex, u, v) {
  if (!tex) return [174, 193, 208, 255];
  const pixel = (a, n) => Math.max(0, Math.min(n - 1, Math.floor(a * n)));
  const i = 4 * (pixel(v, tex.height) * tex.width + pixel(u, tex.width));
  return tex.data.subarray(i, i + 4);
}

export function project(data, { view = "three-quarter", size = 1600 }) {
  if (!Object.hasOwn(views, view) || !Number.isInteger(size) || size < 128 || size > 4096)
    throw Error("Invalid view or size");
  const z = unit(views[view]),
    x = z[1] === 1 || z[1] === -1 ? [1, 0, 0] : unit(cross([0, 1, 0], z)),
    y = cross(x, z);
  const graph = buildSceneGraph(visible(data), 1);
  if (graph.totalTriangles > 30000) throw Error("Use a smaller low-poly model");
  const mats = computeWorldMatrices(graph.nodes),
    maps = textures(graph.texturesList);
  const triangles = [];
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity;
  for (const node of graph.nodes)
    for (const [key, bucket] of node.buckets || []) {
      const { positions, uvs } = bucket;
      for (let k = 0; k < positions.length; k += 9) {
        const points = [k, k + 3, k + 6].map((i) => {
          const p = transformPoint(mats[node.index], ...positions.slice(i, i + 3));
          const a = dot(p, x),
            h = dot(p, y);
          l = Math.min(l, a);
          r = Math.max(r, a);
          t = Math.min(t, h);
          b = Math.max(b, h);
          return [a, h, dot(p, z), uvs[(2 * i) / 3], uvs[(2 * i) / 3 + 1]];
        });
        if (Math.abs(edge(...points)) < 1e-10) continue;
        if (edge(...points) < 0) points.reverse();
        const [a, c, d] = points;
        const normal = unit(
          cross(
            c.slice(0, 3).map((v, i) => v - a[i]),
            d.slice(0, 3).map((v, i) => v - a[i]),
          ),
        );
        const light = 0.72 + 0.28 * dot(normal, [-0.35, -0.55, 0.75]);
        triangles.push({ points, light, tex: maps[key], name: node.name });
      }
    }
  if (!triangles.length || !Number.isFinite(l + r + t + b)) throw Error("No visible geometry");
  const scale = (size * 0.9) / Math.max(r - l, b - t);
  for (const tri of triangles) {
    for (const p of tri.points) {
      p[0] = (p[0] - (r + l) / 2) * scale + size / 2;
      p[1] = (p[1] - (b + t) / 2) * scale + size / 2;
      p[2] *= scale;
    }
    const xs = tri.points.map((p) => p[0]),
      ys = tri.points.map((p) => p[1]);
    Object.assign(tri, {
      left: Math.min(...xs),
      right: Math.max(...xs),
      top: Math.min(...ys),
      bottom: Math.max(...ys),
    });
  }
  return triangles;
}
