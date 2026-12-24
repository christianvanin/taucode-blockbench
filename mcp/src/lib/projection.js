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
  "three-quarter-back": [-1, 0.82, -1.5],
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

export function listTopLevelParts(data) {
  const groups = new Map((data.groups || []).map((g) => [g.uuid, g]));
  const elById = new Map((data.elements || []).map((e) => [e.uuid || e.name, e]));
  const parts = [];
  const seen = new Set();
  for (const item of data.outliner || []) {
    if (typeof item === "string") {
      const el = elById.get(item);
      const name = el?.name || item;
      if (name && !seen.has(name)) {
        seen.add(name);
        parts.push(name);
      }
    } else if (item && typeof item === "object") {
      const meta = (item.uuid && groups.get(item.uuid)) || item;
      const name = meta.name || item.name || item.uuid;
      if (name && !seen.has(name)) {
        seen.add(name);
        parts.push(name);
      }
    }
  }
  if (!parts.length) {
    for (const el of data.elements || []) {
      const name = el.name || el.uuid;
      if (name && !seen.has(name)) {
        seen.add(name);
        parts.push(name);
      }
    }
  }
  return parts;
}

function normalizeNameSet(val) {
  if (!val) return null;
  const arr = Array.isArray(val) ? val : [val];
  const s = new Set(arr.map((x) => String(x || "").trim().toLowerCase()).filter(Boolean));
  return s.size ? s : null;
}

function collectMatchingUuids(data, nameSet) {
  const matchedSet = new Set();
  if (!nameSet) return matchedSet;
  const groups = new Map((data.groups || []).map((g) => [g.uuid, g]));
  const elById = new Map((data.elements || []).map((e) => [e.uuid || e.name, e]));
  function walk(item, matched = false) {
    if (typeof item === "string") {
      const el = elById.get(item);
      const nm = el && (nameSet.has(String(el.name || "").toLowerCase()) || nameSet.has(String(el.uuid || "").toLowerCase()));
      if (matched || nm) matchedSet.add(item);
      return;
    }
    if (!item) return;
    const meta = (item.uuid && groups.get(item.uuid)) || item;
    const gm =
      nameSet.has(String(meta.name || "").toLowerCase()) ||
      nameSet.has(String(item.name || "").toLowerCase()) ||
      nameSet.has(String(item.uuid || "").toLowerCase());
    for (const c of item.children || []) walk(c, matched || gm);
  }
  for (const item of data.outliner || []) walk(item);
  for (const e of data.elements || []) {
    if (nameSet.has(String(e.name || "").toLowerCase()) || nameSet.has(String(e.uuid || "").toLowerCase())) {
      matchedSet.add(e.uuid || e.name);
    }
  }
  return matchedSet;
}

// Keep hidden descendants out of the scene builder's unplaced-element fallback.
function visible(data, isolate, exclude) {
  const hidden = new Set();
  const isoNames = normalizeNameSet(isolate);
  const excNames = normalizeNameSet(exclude);
  const isolated = isoNames ? collectMatchingUuids(data, isoNames) : null;
  const excluded = excNames ? collectMatchingUuids(data, excNames) : null;
  const groups = new Map((data.groups || []).map((g) => [g.uuid, g]));
  function walk(item, off = false) {
    if (typeof item === "string") {
      if (off) hidden.add(item);
      return;
    }
    if (!item) return;
    const meta = (item.uuid && groups.get(item.uuid)) || item;
    const isOff = off || item.visibility === false || meta.visibility === false;
    for (const c of item.children || []) walk(c, isOff);
  }
  for (const item of data.outliner || []) walk(item);
  return {
    ...data,
    elements: (data.elements || []).filter((e) => {
      const id = e.uuid || e.name;
      if (hidden.has(id) || !["cube", "mesh"].includes(e.type || "cube")) return false;
      if (excluded && excluded.has(id)) return false;
      if (isolated && !isolated.has(id)) return false;
      return true;
    }),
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

export function project(
  data,
  {
    view = "three-quarter",
    size = 1600,
    isolate = undefined,
    exclude = undefined,
    yaw = undefined,
    pitch = undefined,
    focus = undefined,
    center = undefined,
    zoom = undefined,
  } = {},
) {
  const hasCustomCamera = yaw !== undefined || pitch !== undefined;
  if ((!hasCustomCamera && !Object.hasOwn(views, view)) || !Number.isInteger(size) || size < 128 || size > 4096)
    throw Error("Invalid view or size");
  let camVec;
  if (hasCustomCamera) {
    const yRad = ((Number(yaw) || 0) * Math.PI) / 180;
    const pRad = (Math.max(-89.9, Math.min(89.9, Number(pitch) || 0)) * Math.PI) / 180;
    camVec = [Math.sin(yRad) * Math.cos(pRad), Math.sin(pRad), Math.cos(yRad) * Math.cos(pRad)];
  } else {
    camVec = views[view];
  }
  const z = unit(camVec),
    x = Math.abs(z[1]) > 0.9999 ? [1, 0, 0] : unit(cross([0, 1, 0], z)),
    y = cross(x, z);
  const visData = visible(data, isolate, exclude);
  const graph = buildSceneGraph(visData, 1);
  if (graph.totalTriangles > 60000) throw Error("Use a smaller low-poly model");
  const mats = computeWorldMatrices(graph.nodes),
    maps = textures(graph.texturesList);

  const focusNameSet = typeof focus === "string" || (Array.isArray(focus) && typeof focus[0] === "string") ? normalizeNameSet(focus) : null;
  const focusUuids = focusNameSet ? collectMatchingUuids(visData, focusNameSet) : null;
  const focusNamesLower = focusNameSet;

  const triangles = [];
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity;
  let fl = Infinity,
    fr = -Infinity,
    ft = Infinity,
    fb = -Infinity;
  for (const node of graph.nodes) {
    const isFocusNode =
      focusNameSet &&
      (focusNamesLower.has(String(node.name || "").toLowerCase()) ||
        (node.uuid && focusUuids.has(node.uuid)));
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
          if (isFocusNode) {
            fl = Math.min(fl, a);
            fr = Math.max(fr, a);
            ft = Math.min(ft, h);
            fb = Math.max(fb, h);
          }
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
  }
  if (!triangles.length || !Number.isFinite(l + r + t + b)) throw Error("No visible geometry");
  const useFocusBounds = Number.isFinite(fl + fr + ft + fb) && Math.max(fr - fl, fb - ft) > 1e-6;
  let cx = useFocusBounds ? (fr + fl) / 2 : (r + l) / 2;
  let cy = useFocusBounds ? (fb + ft) / 2 : (b + t) / 2;
  const centerVec = Array.isArray(center) && center.length >= 3 ? center : Array.isArray(focus) && focus.length >= 3 && typeof focus[0] === "number" ? focus : null;
  if (centerVec) {
    cx = dot(centerVec, x);
    cy = dot(centerVec, y);
  }
  const span = useFocusBounds ? Math.max(fr - fl, fb - ft) : Math.max(r - l, b - t);
  const zoomMul = zoom !== undefined && Number(zoom) > 0 ? Number(zoom) : 1;
  const scale = ((size * (useFocusBounds ? 0.72 : 0.9)) / Math.max(span, 1e-5)) * zoomMul;
  for (const tri of triangles) {
    for (const p of tri.points) {
      p[0] = (p[0] - cx) * scale + size / 2;
      p[1] = (p[1] - cy) * scale + size / 2;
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
