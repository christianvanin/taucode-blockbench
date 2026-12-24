// Node.js Lossless Blockbench (.bbmodel) Exporter for MCP (`bb_export_model`)
// Supports: glb, gltf, obj (+ mtl + png), stl
// Options: scale, fps, includeTextures, includeAnimations, animation (single clip name), splitAnimations
import fs from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const BASE_SCALE = 1 / 16;

const FACE_DEFS = {
  north: { dir: [0, 0, -1], corners: (x1, y1, z1, x2, y2, z2) => [[x2, y2, z1], [x1, y2, z1], [x1, y1, z1], [x2, y1, z1]] },
  south: { dir: [0, 0, 1], corners: (x1, y1, z1, x2, y2, z2) => [[x1, y2, z2], [x2, y2, z2], [x2, y1, z2], [x1, y1, z2]] },
  east: { dir: [1, 0, 0], corners: (x1, y1, z1, x2, y2, z2) => [[x2, y2, z2], [x2, y2, z1], [x2, y1, z1], [x2, y1, z2]] },
  west: { dir: [-1, 0, 0], corners: (x1, y1, z1, x2, y2, z2) => [[x1, y2, z1], [x1, y2, z2], [x1, y1, z2], [x1, y1, z1]] },
  up: { dir: [0, 1, 0], corners: (x1, y1, z1, x2, y2, z2) => [[x1, y2, z1], [x2, y2, z1], [x2, y2, z2], [x1, y2, z2]] },
  down: { dir: [0, -1, 0], corners: (x1, y1, z1, x2, y2, z2) => [[x1, y1, z2], [x2, y1, z2], [x2, y1, z1], [x1, y1, z1]] },
};

// --- Safe Molang Evaluator ---
const MATH_FUNCS = {
  sin: (x) => Math.sin(x * DEG2RAD), cos: (x) => Math.cos(x * DEG2RAD),
  abs: (x) => Math.abs(x), floor: (x) => Math.floor(x), ceil: (x) => Math.ceil(x),
  round: (x) => Math.round(x), sqrt: (x) => Math.sqrt(Math.max(0, x)),
  pow: (a, b) => Math.pow(a, b), min: (a, b) => Math.min(a, b), max: (a, b) => Math.max(a, b),
  mod: (a, b) => (b === 0 ? 0 : a % b), clamp: (v, lo, hi) => Math.min(Math.max(v, lo), hi),
  lerp: (a, b, t) => a + (b - a) * t, atan2: (y, x) => Math.atan2(y, x) * RAD2DEG,
  asin: (x) => Math.asin(Math.min(1, Math.max(-1, x))) * RAD2DEG,
  acos: (x) => Math.acos(Math.min(1, Math.max(-1, x))) * RAD2DEG,
  exp: (x) => Math.exp(x), ln: (x) => Math.log(Math.max(1e-9, x)),
};

function tokenizeMolang(expr) {
  const tokens = [];
  let i = 0;
  const n = expr.length;
  while (i < n) {
    const ch = expr[i];
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") { i++; continue; }
    if ((ch >= "0" && ch <= "9") || (ch === "." && i + 1 < n && expr[i + 1] >= "0" && expr[i + 1] <= "9")) {
      let start = i;
      while (i < n && ((expr[i] >= "0" && expr[i] <= "9") || expr[i] === ".")) i++;
      if (i < n && (expr[i] === "e" || expr[i] === "E")) {
        i++;
        if (i < n && (expr[i] === "+" || expr[i] === "-")) i++;
        while (i < n && expr[i] >= "0" && expr[i] <= "9") i++;
      }
      tokens.push({ type: "num", value: parseFloat(expr.slice(start, i)) });
      continue;
    }
    if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_") {
      let start = i;
      while (i < n && ((expr[i] >= "a" && expr[i] <= "z") || (expr[i] >= "A" && expr[i] <= "Z") || (expr[i] >= "0" && expr[i] <= "9") || expr[i] === "_" || expr[i] === ".")) i++;
      tokens.push({ type: "id", value: expr.slice(start, i).toLowerCase() });
      continue;
    }
    if ("+-*/(),".includes(ch)) { tokens.push({ type: "op", value: ch }); i++; continue; }
    i++;
  }
  return tokens;
}

function evalMolang(input, animTime) {
  if (typeof input === "number") return Number.isFinite(input) ? input : 0;
  if (input === null || input === undefined) return 0;
  const raw = String(input).trim();
  if (!raw) return 0;
  const direct = Number(raw);
  if (Number.isFinite(direct)) return direct;
  const tokens = tokenizeMolang(raw);
  let pos = 0;
  const peek = () => tokens[pos] || null;
  const consume = () => tokens[pos++];
  function parseExpr() {
    let left = parseTerm();
    while (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value;
      const right = parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }
  function parseTerm() {
    let left = parseUnary();
    while (peek() && peek().type === "op" && (peek().value === "*" || peek().value === "/")) {
      const op = consume().value;
      const right = parseUnary();
      left = op === "*" ? left * right : right === 0 ? 0 : left / right;
    }
    return left;
  }
  function parseUnary() {
    if (peek() && peek().type === "op" && peek().value === "-") { consume(); return -parseUnary(); }
    if (peek() && peek().type === "op" && peek().value === "+") { consume(); return parseUnary(); }
    return parsePrimary();
  }
  function parsePrimary() {
    const tk = peek();
    if (!tk) return 0;
    if (tk.type === "num") { consume(); return tk.value; }
    if (tk.type === "op" && tk.value === "(") {
      consume();
      const val = parseExpr();
      if (peek() && peek().type === "op" && peek().value === ")") consume();
      return val;
    }
    if (tk.type === "id") {
      consume();
      const id = tk.value;
      if (id === "query.anim_time" || id === "q.anim_time" || id === "query.life_time" || id === "q.life_time") return animTime;
      if (id === "math.pi") return Math.PI;
      if (peek() && peek().type === "op" && peek().value === "(") {
        consume();
        const args = [];
        while (peek() && !(peek().type === "op" && peek().value === ")")) {
          args.push(parseExpr());
          if (peek() && peek().type === "op" && peek().value === ",") consume();
          else break;
        }
        if (peek() && peek().type === "op" && peek().value === ")") consume();
        const fnName = id.startsWith("math.") ? id.slice(5) : id;
        const fn = MATH_FUNCS[fnName];
        return fn ? fn(...args) : 0;
      }
      return 0;
    }
    consume();
    return 0;
  }
  const out = parseExpr();
  return Number.isFinite(out) ? out : 0;
}

// --- Math Helpers ---
function eulerZYXToQuat(rx, ry, rz) {
  const cx = Math.cos(rx * 0.5), sx = Math.sin(rx * 0.5);
  const cy = Math.cos(ry * 0.5), sy = Math.sin(ry * 0.5);
  const cz = Math.cos(rz * 0.5), sz = Math.sin(rz * 0.5);
  const x = sx * cy * cz - cx * sy * sz;
  const y = cx * sy * cz + sx * cy * sz;
  const z = cx * cy * sz - sx * sy * cz;
  const w = cx * cy * cz + sx * sy * sz;
  const len = Math.hypot(x, y, z, w) || 1;
  return [x / len, y / len, z / len, w / len];
}

function composeMat4(t, q, s) {
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const [sx, sy, sz] = s;
  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    t[0], t[1], t[2], 1,
  ];
}

function mulMat4(a, b) {
  const out = new Array(16);
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4], b1 = b[col * 4 + 1], b2 = b[col * 4 + 2], b3 = b[col * 4 + 3];
    out[col * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

export function transformPoint(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

function transformNormal(m, x, y, z) {
  const nx = m[0] * x + m[4] * y + m[8] * z;
  const ny = m[1] * x + m[5] * y + m[9] * z;
  const nz = m[2] * x + m[6] * y + m[10] * z;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

// --- Lossless PNG Texture Extraction & Alpha Detection ---
function extractLosslessTextures(texturesList) {
  const results = [];
  for (let i = 0; i < texturesList.length; i++) {
    const tex = texturesList[i] || {};
    const src = typeof tex.source === "string" ? tex.source.trim() : "";
    const pngMatch = src.match(/^data:image\/png;base64,(.+)$/i);
    let pngBytes = null;
    let alphaMode = "OPAQUE";

    if (pngMatch) {
      try {
        const buf = Buffer.from(pngMatch[1], "base64");
        pngBytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
        const decoded = PNG.sync.read(buf);
        let hasZero = false;
        let hasPartial = false;
        for (let p = 3; p < decoded.data.length; p += 4) {
          const a = decoded.data[p];
          if (a === 0) hasZero = true;
          else if (a < 250) { hasPartial = true; break; }
        }
        if (hasPartial) alphaMode = "BLEND";
        else if (hasZero) alphaMode = "MASK";
      } catch {
        // Keep pngBytes if Buffer.from succeeded even if PNG header inspect fails
      }
    }

    results.push({
      index: i,
      name: tex.name || `texture_${i}`,
      pngBytes,
      alphaMode,
    });
  }
  return results;
}

// --- Geometry & Scene Graph ---
function buildUvCorners(uvArr, rotDeg, uvW, uvH) {
  const u1 = (uvArr[0] || 0) / uvW;
  const v1 = (uvArr[1] || 0) / uvH;
  const u2 = (uvArr[2] !== undefined ? uvArr[2] : uvW) / uvW;
  const v2 = (uvArr[3] !== undefined ? uvArr[3] : uvH) / uvH;
  let pts = [[u1, v1], [u2, v1], [u2, v2], [u1, v2]];
  const steps = (((rotDeg || 0) / 90) % 4 + 4) % 4;
  for (let s = 0; s < steps; s++) pts = [pts[3], pts[0], pts[1], pts[2]];
  return pts;
}

function resolveTextureIndex(faceTex, texturesList) {
  if (faceTex === null || faceTex === undefined || faceTex === false) return -1;
  if (typeof faceTex === "number") return faceTex >= 0 && faceTex < texturesList.length ? faceTex : -1;
  if (typeof faceTex === "string") {
    const idxById = texturesList.findIndex((t) => String(t.id) === faceTex || t.uuid === faceTex || t.name === faceTex);
    if (idxById >= 0) return idxById;
    const num = parseInt(faceTex, 10);
    if (!Number.isNaN(num) && num >= 0 && num < texturesList.length) return num;
  }
  return -1;
}

function buildCubePrimitives(el, texturesList, defaultRes, scale) {
  const inflate = Number(el.inflate || 0);
  const from = el.from || [0, 0, 0];
  const to = el.to || [1, 1, 1];
  const origin = el.origin || [0, 0, 0];
  const x1 = (from[0] - inflate - origin[0]) * scale;
  const y1 = (from[1] - inflate - origin[1]) * scale;
  const z1 = (from[2] - inflate - origin[2]) * scale;
  const x2 = (to[0] + inflate - origin[0]) * scale;
  const y2 = (to[1] + inflate - origin[1]) * scale;
  const z2 = (to[2] + inflate - origin[2]) * scale;

  const faces = el.faces || {};
  const buckets = new Map();
  let triCount = 0;
  const faceNames = ["north", "south", "east", "west", "up", "down"];
  const hasExplicitFaces = Object.keys(faces).length > 0;

  for (const faceName of faceNames) {
    const f = hasExplicitFaces ? faces[faceName] : { uv: [0, 0, defaultRes.width, defaultRes.height], texture: 0 };
    if (!f || (hasExplicitFaces && f.texture === null)) continue;
    const texIdx = resolveTextureIndex(f.texture, texturesList);
    const matKey = texIdx >= 0 ? texIdx : -1;
    const texMeta = texIdx >= 0 ? texturesList[texIdx] : null;
    const uvW = (texMeta && (texMeta.uv_width || texMeta.width)) || defaultRes.width || 16;
    const uvH = (texMeta && (texMeta.uv_height || texMeta.height)) || defaultRes.height || 16;
    const def = FACE_DEFS[faceName];
    const corners = def.corners(x1, y1, z1, x2, y2, z2);
    const uv = Array.isArray(f.uv) && f.uv.length >= 4 ? f.uv : [0, 0, uvW, uvH];
    const uvPts = buildUvCorners(uv, f.rotation || 0, uvW, uvH);
    if (!buckets.has(matKey)) buckets.set(matKey, { positions: [], normals: [], uvs: [] });
    const b = buckets.get(matKey);
    const n = def.dir;
    for (const idx of [0, 2, 1, 0, 3, 2]) {
      const p = corners[idx], t = uvPts[idx];
      b.positions.push(p[0], p[1], p[2]);
      b.normals.push(n[0], n[1], n[2]);
      b.uvs.push(t[0], t[1]);
    }
    triCount += 2;
  }
  return { buckets, triCount };
}

function orderQuadVertexIds(vIds, verts) {
  if (!Array.isArray(vIds) || vIds.length !== 4) return vIds;
  const p = vIds.map((id) => verts[id] || [0, 0, 0]);
  const crossDot = (a, b, c, d) => {
    const u1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v1 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const u2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const v2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n1 = [u1[1] * v1[2] - u1[2] * v1[1], u1[2] * v1[0] - u1[0] * v1[2], u1[0] * v1[1] - u1[1] * v1[0]];
    const n2 = [u2[1] * v2[2] - u2[2] * v2[1], u2[2] * v2[0] - u2[0] * v2[2], u2[0] * v2[1] - u2[1] * v2[0]];
    return n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2];
  };
  if (crossDot(p[0], p[1], p[2], p[3]) >= 0) return vIds;
  if (crossDot(p[0], p[1], p[3], p[2]) >= 0) return [vIds[0], vIds[1], vIds[3], vIds[2]];
  return [vIds[0], vIds[2], vIds[1], vIds[3]];
}

function buildMeshPrimitives(el, texturesList, defaultRes, scale) {
  const verts = el.vertices || {};
  const faces = el.faces || {};
  const buckets = new Map();
  let triCount = 0;

  for (const faceKey of Object.keys(faces)) {
    const f = faces[faceKey];
    if (!f || !Array.isArray(f.vertices) || f.vertices.length < 3 || f.texture === null) continue;
    const texIdx = resolveTextureIndex(f.texture, texturesList);
    const matKey = texIdx >= 0 ? texIdx : -1;
    const texMeta = texIdx >= 0 ? texturesList[texIdx] : null;
    const uvW = (texMeta && (texMeta.uv_width || texMeta.width)) || defaultRes.width || 16;
    const uvH = (texMeta && (texMeta.uv_height || texMeta.height)) || defaultRes.height || 16;
    if (!buckets.has(matKey)) buckets.set(matKey, { positions: [], normals: [], uvs: [] });
    const b = buckets.get(matKey);
    const vIds = orderQuadVertexIds(f.vertices, verts), faceUv = f.uv || {};

    for (let i = 1; i < vIds.length - 1; i++) {
      const p0 = verts[vIds[0]] || [0, 0, 0];
      const p1 = verts[vIds[i]] || [0, 0, 0];
      const p2 = verts[vIds[i + 1]] || [0, 0, 0];
      const ax = (p1[0] - p0[0]) * scale, ay = (p1[1] - p0[1]) * scale, az = (p1[2] - p0[2]) * scale;
      const bx = (p2[0] - p0[0]) * scale, by = (p2[1] - p0[1]) * scale, bz = (p2[2] - p0[2]) * scale;
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const nlen = Math.hypot(nx, ny, nz) || 1;
      nx /= nlen; ny /= nlen; nz /= nlen;

      for (const vid of [vIds[0], vIds[i], vIds[i + 1]]) {
        const vp = verts[vid] || [0, 0, 0];
        b.positions.push(vp[0] * scale, vp[1] * scale, vp[2] * scale);
        b.normals.push(nx, ny, nz);
        const uvp = faceUv[vid] || [0, 0];
        b.uvs.push((uvp[0] || 0) / uvW, (uvp[1] || 0) / uvH);
      }
      triCount += 1;
    }
  }
  return { buckets, triCount };
}

export function buildSceneGraph(data, scale) {
  const defaultRes = { width: data.resolution?.width || 16, height: data.resolution?.height || 16 };
  const texturesList = Array.isArray(data.textures) ? data.textures : [];
  const elements = Array.isArray(data.elements) ? data.elements : [];

  const elementMap = new Map();
  let totalTriangles = 0;
  for (const el of elements) {
    if (el.visibility === false) continue;
    const id = el.uuid || el.name;
    const built = el.type === "mesh"
      ? buildMeshPrimitives(el, texturesList, defaultRes, scale)
      : buildCubePrimitives(el, texturesList, defaultRes, scale);
    totalTriangles += built.triCount;
    elementMap.set(id, {
      el,
      origin: el.origin || [0, 0, 0],
      rotation: el.rotation || [0, 0, 0],
      buckets: built.buckets,
    });
  }

  const groupMetaMap = new Map();
  if (Array.isArray(data.groups)) {
    for (const g of data.groups) if (g && g.uuid) groupMetaMap.set(g.uuid, g);
  }

  const nodes = [];
  const usedNames = new Map();
  const uniqueNodeName = (raw, fallback) => {
    const base = String(raw || fallback || "node").replace(/[./\\:\s]+/g, "_");
    const count = usedNames.get(base) || 0;
    usedNames.set(base, count + 1);
    return count === 0 ? base : `${base}_${count}`;
  };

  const bonesByUuid = new Map();
  const bonesByName = new Map();
  const placedElements = new Set();

  const rootNode = {
    index: 0,
    name: uniqueNodeName(data.name, "bbmodel_root"),
    translation: [0, 0, 0],
    rotationEuler: [0, 0, 0],
    rotation: [0, 0, 0, 1],
    scale: [1, 1, 1],
    children: [],
    buckets: null,
  };
  nodes.push(rootNode);

  function addElementNode(elId, parentNode, parentOrigin) {
    const entry = elementMap.get(elId);
    if (!entry || placedElements.has(elId)) return;
    placedElements.add(elId);
    const [ox, oy, oz] = entry.origin;
    const [rxDeg, ryDeg, rzDeg] = entry.rotation;
    const rx = rxDeg * DEG2RAD, ry = ryDeg * DEG2RAD, rz = rzDeg * DEG2RAD;
    const node = {
      index: nodes.length,
      name: uniqueNodeName(entry.el.name || entry.el.uuid, "element"),
      translation: [(ox - parentOrigin[0]) * scale, (oy - parentOrigin[1]) * scale, (oz - parentOrigin[2]) * scale],
      rotationEuler: [rx, ry, rz],
      rotation: eulerZYXToQuat(rx, ry, rz),
      scale: [1, 1, 1],
      children: [],
      buckets: entry.buckets,
    };
    nodes.push(node);
    parentNode.children.push(node.index);
  }

  function walkOutliner(item, parentNode, parentOrigin) {
    if (typeof item === "string") { addElementNode(item, parentNode, parentOrigin); return; }
    if (!item || typeof item !== "object") return;
    const meta = (item.uuid && groupMetaMap.get(item.uuid)) || item;
    if (meta.visibility === false) return;
    const origin = meta.origin || [0, 0, 0];
    const rot = meta.rotation || [0, 0, 0];
    const rx = rot[0] * DEG2RAD, ry = rot[1] * DEG2RAD, rz = rot[2] * DEG2RAD;
    const node = {
      index: nodes.length,
      name: uniqueNodeName(meta.name || meta.uuid, "group"),
      translation: [(origin[0] - parentOrigin[0]) * scale, (origin[1] - parentOrigin[1]) * scale, (origin[2] - parentOrigin[2]) * scale],
      rotationEuler: [rx, ry, rz],
      rotation: eulerZYXToQuat(rx, ry, rz),
      scale: [1, 1, 1],
      children: [],
      buckets: null,
    };
    nodes.push(node);
    parentNode.children.push(node.index);
    if (meta.uuid) bonesByUuid.set(meta.uuid, node);
    if (meta.name) bonesByName.set(meta.name, node);
    for (const child of Array.isArray(item.children) ? item.children : []) walkOutliner(child, node, origin);
  }

  if (Array.isArray(data.outliner) && data.outliner.length > 0) {
    for (const item of data.outliner) walkOutliner(item, rootNode, [0, 0, 0]);
  }
  for (const elId of elementMap.keys()) {
    if (!placedElements.has(elId)) addElementNode(elId, rootNode, [0, 0, 0]);
  }

  return { nodes, bonesByUuid, bonesByName, totalTriangles, texturesList };
}

// --- Animation Helpers ---
function isMolangExpression(val) {
  if (typeof val === "number" || val === null || val === undefined) return false;
  const raw = String(val).trim();
  return raw !== "" && !Number.isFinite(Number(raw));
}

function channelUsesMolangOrSpline(keyframes) {
  for (const kf of keyframes) {
    if (kf.interpolation === "catmullrom" || kf.interpolation === "bezier") return true;
    const dp = Array.isArray(kf.data_points) && kf.data_points.length > 0 ? kf.data_points[0] : null;
    if (dp && (isMolangExpression(dp.x) || isMolangExpression(dp.y) || isMolangExpression(dp.z))) return true;
  }
  return false;
}

function evalKeyframeVec(kf, time, defaultVal) {
  const dp = Array.isArray(kf.data_points) && kf.data_points.length > 0 ? kf.data_points[0] : null;
  if (!dp) return [defaultVal, defaultVal, defaultVal];
  const ev = (raw) => (raw === undefined || raw === null || raw === "" ? defaultVal : evalMolang(raw, time));
  return [ev(dp.x), ev(dp.y), ev(dp.z)];
}

function interpolateChannel(keyframes, time, defaultVal) {
  if (!keyframes || keyframes.length === 0) return null;
  if (keyframes.length === 1 || time <= keyframes[0].time) return evalKeyframeVec(keyframes[0], time, defaultVal);
  const last = keyframes[keyframes.length - 1];
  if (time >= last.time) return evalKeyframeVec(last, time, defaultVal);
  let idx = 0;
  for (let i = 0; i < keyframes.length - 1; i++) {
    if (time >= keyframes[i].time && time <= keyframes[i + 1].time) { idx = i; break; }
  }
  const k1 = keyframes[idx], k2 = keyframes[idx + 1];
  const span = k2.time - k1.time;
  const alpha = span > 1e-6 ? (time - k1.time) / span : 0;
  if (k1.interpolation === "step") return evalKeyframeVec(k1, time, defaultVal);
  const v1 = evalKeyframeVec(k1, time, defaultVal), v2 = evalKeyframeVec(k2, time, defaultVal);
  if (k1.interpolation === "catmullrom" && keyframes.length >= 3) {
    const v0 = evalKeyframeVec(keyframes[Math.max(0, idx - 1)], time, defaultVal);
    const v3 = evalKeyframeVec(keyframes[Math.min(keyframes.length - 1, idx + 2)], time, defaultVal);
    const t = alpha, t2 = t * t, t3 = t2 * t, out = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      out[c] = 0.5 * (2 * v1[c] + (-v0[c] + v2[c]) * t + (2 * v0[c] - 5 * v1[c] + 4 * v2[c] - v3[c]) * t2 + (-v0[c] + 3 * v1[c] - 3 * v2[c] + v3[c]) * t3);
    }
    return out;
  }
  return [v1[0] + (v2[0] - v1[0]) * alpha, v1[1] + (v2[1] - v1[1]) * alpha, v1[2] + (v2[2] - v1[2]) * alpha];
}

function buildSampleTimestamps(keyframes, duration, fps, forceBake) {
  const set = new Set();
  for (const kf of keyframes) set.add(Math.round(Math.max(0, Number(kf.time || 0)) * 10000) / 10000);
  if (forceBake && duration > 0) {
    const step = 1 / fps;
    const count = Math.ceil(duration * fps);
    for (let i = 0; i <= count; i++) set.add(Math.round(Math.min(duration, i * step) * 10000) / 10000);
  }
  const times = Array.from(set).sort((a, b) => a - b);
  return times.length ? times : [0];
}

function rotationNeedsSubdivision(keyframes) {
  for (let i = 0; i < keyframes.length - 1; i++) {
    if (keyframes[i].interpolation === "step") continue;
    const v1 = evalKeyframeVec(keyframes[i], keyframes[i].time, 0);
    const v2 = evalKeyframeVec(keyframes[i + 1], keyframes[i + 1].time, 0);
    if (Math.max(Math.abs(v2[0] - v1[0]), Math.abs(v2[1] - v1[1]), Math.abs(v2[2] - v1[2])) > 45) return true;
  }
  return false;
}

// --- glTF 2.0 / GLB Builder ---
function buildGltfDocument(data, opts) {
  const scale = BASE_SCALE * Number(opts.scale ?? 1);
  const includeTextures = opts.includeTextures !== false;
  const includeAnimations = opts.includeAnimations !== false;
  const fps = Math.max(1, Number(opts.fps ?? 60));
  const binaryMode = Boolean(opts.binary);

  const graph = buildSceneGraph(data, scale);
  const extractedTextures = includeTextures ? extractLosslessTextures(graph.texturesList) : [];

  const binChunks = [];
  let binByteLength = 0;
  function appendToBuffer(u8) {
    const pad = (4 - (binByteLength % 4)) % 4;
    if (pad > 0) { binChunks.push(new Uint8Array(pad)); binByteLength += pad; }
    const byteOffset = binByteLength;
    binChunks.push(u8);
    binByteLength += u8.byteLength;
    return { byteOffset, byteLength: u8.byteLength };
  }

  const bufferViews = [];
  const accessors = [];
  function addBufferView(u8, target) {
    const { byteOffset, byteLength } = appendToBuffer(u8);
    const bv = { buffer: 0, byteOffset, byteLength };
    if (target) bv.target = target;
    bufferViews.push(bv);
    return bufferViews.length - 1;
  }
  function addFloatAccessor(arr, type, compCount, target, includeMinMax) {
    const f32 = new Float32Array(arr);
    const bvIdx = addBufferView(new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength), target);
    const count = f32.length / compCount;
    const acc = { bufferView: bvIdx, componentType: 5126, count, type };
    if (includeMinMax && count > 0) {
      const min = new Array(compCount).fill(Infinity);
      const max = new Array(compCount).fill(-Infinity);
      for (let i = 0; i < f32.length; i += compCount) {
        for (let c = 0; c < compCount; c++) {
          const v = f32[i + c];
          if (v < min[c]) min[c] = v;
          if (v > max[c]) max[c] = v;
        }
      }
      acc.min = min; acc.max = max;
    }
    accessors.push(acc);
    return accessors.length - 1;
  }

  const samplers = [{ magFilter: 9728, minFilter: 9728, wrapS: 33071, wrapT: 33071 }];
  const images = [], textures = [], materials = [];
  const texIndexToMat = new Map();

  for (const tex of extractedTextures) {
    if (!tex.pngBytes) continue;
    const imgObj = binaryMode
      ? { bufferView: addBufferView(tex.pngBytes, 0), mimeType: "image/png", name: tex.name }
      : { uri: `data:image/png;base64,${Buffer.from(tex.pngBytes).toString("base64")}`, mimeType: "image/png", name: tex.name };
    const imgIdx = images.push(imgObj) - 1;
    const texIdx = textures.push({ sampler: 0, source: imgIdx, name: tex.name }) - 1;
    const matObj = {
      name: tex.name,
      doubleSided: true,
      pbrMetallicRoughness: { baseColorTexture: { index: texIdx }, metallicFactor: 0.04, roughnessFactor: 0.78 },
      alphaMode: tex.alphaMode,
    };
    if (tex.alphaMode === "MASK") matObj.alphaCutoff = 0.05;
    texIndexToMat.set(tex.index, materials.push(matObj) - 1);
  }

  let fallbackMatIdx = -1;
  const getFallbackMat = () => {
    if (fallbackMatIdx < 0) {
      fallbackMatIdx = materials.push({
        name: "default_material",
        doubleSided: true,
        pbrMetallicRoughness: { baseColorFactor: [0.6, 0.64, 0.7, 1.0], metallicFactor: 0.05, roughnessFactor: 0.72 },
      }) - 1;
    }
    return fallbackMatIdx;
  };

  const meshes = [], gltfNodes = [];
  for (const node of graph.nodes) {
    const gNode = { name: node.name };
    if (node.translation.some((v) => v !== 0)) gNode.translation = node.translation;
    if (Math.abs(node.rotation[0]) > 1e-7 || Math.abs(node.rotation[1]) > 1e-7 || Math.abs(node.rotation[2]) > 1e-7 || Math.abs(node.rotation[3] - 1) > 1e-7) {
      gNode.rotation = node.rotation;
    }
    if (node.scale.some((v) => v !== 1)) gNode.scale = node.scale;
    if (node.children.length > 0) gNode.children = node.children;

    if (node.buckets && node.buckets.size > 0) {
      const primitives = [];
      for (const [matKey, b] of node.buckets.entries()) {
        if (b.positions.length === 0) continue;
        primitives.push({
          attributes: {
            POSITION: addFloatAccessor(b.positions, "VEC3", 3, 34962, true),
            NORMAL: addFloatAccessor(b.normals, "VEC3", 3, 34962, false),
            TEXCOORD_0: addFloatAccessor(b.uvs, "VEC2", 2, 34962, false),
          },
          material: matKey >= 0 && texIndexToMat.has(matKey) ? texIndexToMat.get(matKey) : getFallbackMat(),
          mode: 4,
        });
      }
      if (primitives.length > 0) gNode.mesh = meshes.push({ name: node.name, primitives }) - 1;
    }
    gltfNodes.push(gNode);
  }

  const gltfAnimations = [];
  let rawAnims = includeAnimations && Array.isArray(data.animations) ? data.animations : [];
  if (typeof opts.animationIndex === "number" && opts.animationIndex >= 0 && opts.animationIndex < rawAnims.length) {
    rawAnims = [rawAnims[opts.animationIndex]];
  } else if (typeof opts.animation === "string" && opts.animation.trim()) {
    const targetName = opts.animation.trim().toLowerCase();
    rawAnims = rawAnims.filter((a) => a && String(a.name || "").toLowerCase() === targetName);
    if (rawAnims.length === 0) {
      throw new Error(`Animation "${opts.animation}" not found in model.`);
    }
  }

  for (let aIdx = 0; aIdx < rawAnims.length; aIdx++) {
    const anim = rawAnims[aIdx];
    if (!anim || typeof anim !== "object") continue;
    const rawAnimators = anim.animators || {};
    let duration = Number(anim.length || 0);
    const parsedBones = [];

    for (const boneKey of Object.keys(rawAnimators)) {
      const boneAnim = rawAnimators[boneKey];
      if (!boneAnim || !Array.isArray(boneAnim.keyframes)) continue;
      const targetNode = graph.bonesByUuid.get(boneKey) || graph.bonesByName.get(boneAnim.name || boneKey);
      if (!targetNode) continue;
      const channels = { position: [], rotation: [], scale: [] };
      for (const kf of boneAnim.keyframes) {
        if (!channels[kf.channel]) continue;
        const t = Math.max(0, Number(kf.time || 0));
        if (t > duration) duration = t;
        channels[kf.channel].push({ time: t, interpolation: kf.interpolation || "linear", data_points: kf.data_points || [{ x: 0, y: 0, z: 0 }] });
      }
      channels.position.sort((a, b) => a.time - b.time);
      channels.rotation.sort((a, b) => a.time - b.time);
      channels.scale.sort((a, b) => a.time - b.time);
      parsedBones.push({ node: targetNode, channels });
    }

    const animChannels = [], animSamplers = [];
    for (const { node, channels } of parsedBones) {
      if (channels.position.length > 0) {
        const kfs = channels.position;
        const allStep = kfs.every((k) => k.interpolation === "step") && !channelUsesMolangOrSpline(kfs);
        const times = buildSampleTimestamps(kfs, duration, fps, !allStep && channelUsesMolangOrSpline(kfs));
        const values = [];
        for (const t of times) {
          const v = interpolateChannel(kfs, t, 0) || [0, 0, 0];
          values.push(node.translation[0] + v[0] * scale, node.translation[1] + v[1] * scale, node.translation[2] + v[2] * scale);
        }
        const sIdx = animSamplers.push({ input: addFloatAccessor(times, "SCALAR", 1, 0, true), output: addFloatAccessor(values, "VEC3", 3, 0, false), interpolation: allStep ? "STEP" : "LINEAR" }) - 1;
        animChannels.push({ sampler: sIdx, target: { node: node.index, path: "translation" } });
      }
      if (channels.rotation.length > 0) {
        const kfs = channels.rotation;
        const allStep = kfs.every((k) => k.interpolation === "step") && !channelUsesMolangOrSpline(kfs);
        const times = buildSampleTimestamps(kfs, duration, fps, !allStep && (channelUsesMolangOrSpline(kfs) || rotationNeedsSubdivision(kfs)));
        const values = [];
        let prevQ = null;
        for (const t of times) {
          const v = interpolateChannel(kfs, t, 0) || [0, 0, 0];
          let q = eulerZYXToQuat(node.rotationEuler[0] + v[0] * DEG2RAD, node.rotationEuler[1] + v[1] * DEG2RAD, node.rotationEuler[2] + v[2] * DEG2RAD);
          if (prevQ && (prevQ[0] * q[0] + prevQ[1] * q[1] + prevQ[2] * q[2] + prevQ[3] * q[3]) < 0) {
            q = [-q[0], -q[1], -q[2], -q[3]];
          }
          prevQ = q;
          values.push(q[0], q[1], q[2], q[3]);
        }
        const sIdx = animSamplers.push({ input: addFloatAccessor(times, "SCALAR", 1, 0, true), output: addFloatAccessor(values, "VEC4", 4, 0, false), interpolation: allStep ? "STEP" : "LINEAR" }) - 1;
        animChannels.push({ sampler: sIdx, target: { node: node.index, path: "rotation" } });
      }
      if (channels.scale.length > 0) {
        const kfs = channels.scale;
        const allStep = kfs.every((k) => k.interpolation === "step") && !channelUsesMolangOrSpline(kfs);
        const times = buildSampleTimestamps(kfs, duration, fps, !allStep && channelUsesMolangOrSpline(kfs));
        const values = [];
        for (const t of times) {
          const v = interpolateChannel(kfs, t, 1) || [1, 1, 1];
          values.push(node.scale[0] * v[0], node.scale[1] * v[1], node.scale[2] * v[2]);
        }
        const sIdx = animSamplers.push({ input: addFloatAccessor(times, "SCALAR", 1, 0, true), output: addFloatAccessor(values, "VEC3", 3, 0, false), interpolation: allStep ? "STEP" : "LINEAR" }) - 1;
        animChannels.push({ sampler: sIdx, target: { node: node.index, path: "scale" } });
      }
    }

    if (animChannels.length > 0) {
      gltfAnimations.push({ name: anim.name || `Animation_${aIdx + 1}`, channels: animChannels, samplers: animSamplers });
    }
  }

  const finalPad = (4 - (binByteLength % 4)) % 4;
  if (finalPad > 0) { binChunks.push(new Uint8Array(finalPad)); binByteLength += finalPad; }
  const binBuffer = Buffer.concat(binChunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));

  const gltf = {
    asset: { version: "2.0", generator: "TauCode Blockbench 3D Studio MCP Exporter" },
    scene: 0,
    scenes: [{ name: data.name || "Scene", nodes: [0] }],
    nodes: gltfNodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [
      binaryMode
        ? { byteLength: binBuffer.byteLength }
        : { byteLength: binBuffer.byteLength, uri: `data:application/octet-stream;base64,${binBuffer.toString("base64")}` },
    ],
  };
  if (images.length > 0) { gltf.samplers = samplers; gltf.images = images; gltf.textures = textures; }
  if (gltfAnimations.length > 0) gltf.animations = gltfAnimations;

  if (meshes.length === 0) throw new Error("Export aborted: no visible 3D geometry found.");

  return {
    gltf,
    binBuffer,
    stats: { triangles: graph.totalTriangles, meshes: meshes.length, textures: images.length, animations: gltfAnimations.length },
  };
}

function packGLB(gltf, binBuffer) {
  const rawJson = Buffer.from(JSON.stringify(gltf), "utf8");
  const jsonPad = (4 - (rawJson.byteLength % 4)) % 4;
  const jsonChunkLen = rawJson.byteLength + jsonPad;
  const binChunkLen = binBuffer.byteLength;
  const totalLen = 12 + 8 + jsonChunkLen + (binChunkLen > 0 ? 8 + binChunkLen : 0);

  const out = Buffer.alloc(totalLen);
  out.writeUInt32LE(0x46546c67, 0); // "glTF"
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(totalLen, 8);

  out.writeUInt32LE(jsonChunkLen, 12);
  out.writeUInt32LE(0x4e4f534a, 16); // "JSON"
  rawJson.copy(out, 20);
  out.fill(0x20, 20 + rawJson.byteLength, 20 + jsonChunkLen);

  if (binChunkLen > 0) {
    const binStart = 20 + jsonChunkLen;
    out.writeUInt32LE(binChunkLen, binStart);
    out.writeUInt32LE(0x004e4942, binStart + 4); // "BIN\0"
    binBuffer.copy(out, binStart + 8);
  }
  return out;
}

export function computeWorldMatrices(nodes) {
  const mats = new Array(nodes.length);
  const id = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const visit = (idx, parent) => {
    const n = nodes[idx];
    const world = mulMat4(parent, composeMat4(n.translation, n.rotation, n.scale));
    mats[idx] = world;
    for (const c of n.children) visit(c, world);
  };
  if (nodes.length > 0) visit(0, id);
  return mats;
}

function writeOBJ(data, outputPath, opts) {
  const scale = BASE_SCALE * Number(opts.scale ?? 1);
  const includeTextures = opts.includeTextures !== false;
  const outDir = path.dirname(outputPath);
  const stem = path.basename(outputPath, path.extname(outputPath));
  const mtlFileName = `${stem}.mtl`;

  const graph = buildSceneGraph(data, scale);
  const extractedTextures = includeTextures ? extractLosslessTextures(graph.texturesList) : [];
  const worldMats = computeWorldMatrices(graph.nodes);

  const objLines = ["# Exported by TauCode Blockbench 3D Studio MCP Exporter", `mtllib ${mtlFileName}`];
  const mtlLines = ["# Materials exported by TauCode Blockbench 3D Studio MCP Exporter"];
  const writtenFiles = [];
  const usedMatKeys = new Set();

  let vOff = 1, vtOff = 1, vnOff = 1;
  for (const node of graph.nodes) {
    if (!node.buckets || node.buckets.size === 0) continue;
    const m = worldMats[node.index];
    objLines.push(`o ${node.name}`);
    for (const [matKey, b] of node.buckets.entries()) {
      if (b.positions.length === 0) continue;
      usedMatKeys.add(matKey);
      objLines.push(`usemtl ${matKey >= 0 ? `mat_${matKey}` : "mat_default"}`);
      const vc = b.positions.length / 3;
      for (let i = 0; i < vc; i++) {
        const p = transformPoint(m, b.positions[i * 3], b.positions[i * 3 + 1], b.positions[i * 3 + 2]);
        const n = transformNormal(m, b.normals[i * 3], b.normals[i * 3 + 1], b.normals[i * 3 + 2]);
        objLines.push(`v ${p[0].toFixed(6)} ${p[1].toFixed(6)} ${p[2].toFixed(6)}`);
        objLines.push(`vt ${b.uvs[i * 2].toFixed(6)} ${(1 - b.uvs[i * 2 + 1]).toFixed(6)}`);
        objLines.push(`vn ${n[0].toFixed(6)} ${n[1].toFixed(6)} ${n[2].toFixed(6)}`);
      }
      for (let i = 0; i < vc; i += 3) {
        objLines.push(`f ${vOff + i}/${vtOff + i}/${vnOff + i} ${vOff + i + 1}/${vtOff + i + 1}/${vnOff + i + 1} ${vOff + i + 2}/${vtOff + i + 2}/${vnOff + i + 2}`);
      }
      vOff += vc; vtOff += vc; vnOff += vc;
    }
  }

  let texCount = 0;
  for (const matKey of usedMatKeys) {
    if (matKey >= 0 && extractedTextures[matKey]?.pngBytes) {
      const tex = extractedTextures[matKey];
      const texName = `${stem}_tex${matKey}.png`;
      const texPath = path.join(outDir, texName);
      fs.writeFileSync(texPath, Buffer.from(tex.pngBytes));
      writtenFiles.push(texPath);
      texCount++;
      mtlLines.push(`newmtl mat_${matKey}`, "Ka 1 1 1", "Kd 1 1 1", "Ks 0.04 0.04 0.04", "d 1", "illum 2", `map_Kd ${texName}`);
      if (tex.alphaMode !== "OPAQUE") mtlLines.push(`map_d ${texName}`);
      mtlLines.push("");
    } else {
      mtlLines.push(matKey >= 0 ? `newmtl mat_${matKey}` : "newmtl mat_default", "Ka 0.6 0.64 0.7", "Kd 0.6 0.64 0.7", "Ks 0.05 0.05 0.05", "d 1", "illum 2", "");
    }
  }

  if (graph.totalTriangles === 0) throw new Error("Export aborted: no visible 3D geometry found.");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(outputPath, objLines.join("\n") + "\n", "utf8");
  const mtlPath = path.join(outDir, mtlFileName);
  fs.writeFileSync(mtlPath, mtlLines.join("\n") + "\n", "utf8");
  writtenFiles.unshift(outputPath, mtlPath);

  return { files: writtenFiles, stats: { triangles: graph.totalTriangles, textures: texCount, animations: 0 } };
}

function writeSTL(data, outputPath, opts) {
  const scale = BASE_SCALE * Number(opts.scale ?? 1);
  const graph = buildSceneGraph(data, scale);
  const worldMats = computeWorldMatrices(graph.nodes);
  const tris = [];
  for (const node of graph.nodes) {
    if (!node.buckets || node.buckets.size === 0) continue;
    const m = worldMats[node.index];
    for (const b of node.buckets.values()) {
      for (let i = 0; i < b.positions.length; i += 9) {
        const p0 = transformPoint(m, b.positions[i], b.positions[i + 1], b.positions[i + 2]);
        const p1 = transformPoint(m, b.positions[i + 3], b.positions[i + 4], b.positions[i + 5]);
        const p2 = transformPoint(m, b.positions[i + 6], b.positions[i + 7], b.positions[i + 8]);
        const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
        const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const len = Math.hypot(nx, ny, nz) || 1;
        tris.push([nx / len, ny / len, nz / len, p0, p1, p2]);
      }
    }
  }
  if (tris.length === 0) throw new Error("Export aborted: no visible 3D geometry found.");
  const out = Buffer.alloc(84 + tris.length * 50);
  out.write("Exported by TauCode Blockbench 3D Studio", 0, "ascii");
  out.writeUInt32LE(tris.length, 80);
  let off = 84;
  for (const [nx, ny, nz, p0, p1, p2] of tris) {
    out.writeFloatLE(nx, off); out.writeFloatLE(ny, off + 4); out.writeFloatLE(nz, off + 8);
    out.writeFloatLE(p0[0], off + 12); out.writeFloatLE(p0[1], off + 16); out.writeFloatLE(p0[2], off + 20);
    out.writeFloatLE(p1[0], off + 24); out.writeFloatLE(p1[1], off + 28); out.writeFloatLE(p1[2], off + 32);
    out.writeFloatLE(p2[0], off + 36); out.writeFloatLE(p2[1], off + 40); out.writeFloatLE(p2[2], off + 44);
    out.writeUInt16LE(0, off + 48);
    off += 50;
  }
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, out);
  return { files: [outputPath], stats: { triangles: tris.length, textures: 0, animations: 0 } };
}

function sanitizeAnimName(name, idx) {
  const clean = String(name || `anim_${idx + 1}`).trim().replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  return clean || `anim_${idx + 1}`;
}

export function exportModel(data, args) {
  const filePath = args.filePath;
  let fmt = typeof args.format === "string" ? args.format.toLowerCase().replace(/^\./, "") : "";
  if (!fmt && typeof args.outputPath === "string") {
    fmt = path.extname(args.outputPath).toLowerCase().replace(/^\./, "");
  }
  if (!fmt) fmt = "glb";
  if (!["glb", "gltf", "obj", "stl"].includes(fmt)) {
    throw new Error(`Unsupported export format "${fmt}". Supported: glb, gltf, obj, stl.`);
  }

  const defaultDir = path.dirname(filePath);
  const defaultStem = path.basename(filePath, path.extname(filePath));
  const outputPath = args.outputPath || path.join(defaultDir, `${defaultStem}.${fmt}`);

  const opts = {
    scale: args.scale ?? 1,
    fps: args.fps ?? 60,
    includeTextures: args.includeTextures !== false,
    includeAnimations: args.includeAnimations !== false,
    animation: args.animation,
  };

  if (fmt === "obj") return { format: fmt, ...writeOBJ(data, outputPath, opts) };
  if (fmt === "stl") return { format: fmt, ...writeSTL(data, outputPath, opts) };

  const animations = Array.isArray(data.animations) ? data.animations : [];
  const shouldSplit = Boolean(args.splitAnimations) && opts.includeAnimations && !opts.animation && animations.length > 1;

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  if (shouldSplit) {
    const outDir = path.dirname(outputPath);
    const stem = path.basename(outputPath, path.extname(outputPath));
    const files = [];
    const used = new Set();
    let lastStats = null;

    for (let i = 0; i < animations.length; i++) {
      let suffix = sanitizeAnimName(animations[i]?.name, i);
      if (used.has(suffix.toLowerCase())) suffix = `${suffix}_${i + 1}`;
      used.add(suffix.toLowerCase());
      const perAnimPath = path.join(outDir, `${stem}_${suffix}.${fmt}`);
      const { gltf, binBuffer, stats } = buildGltfDocument(data, { ...opts, binary: fmt === "glb", animationIndex: i });
      lastStats = stats;
      if (fmt === "glb") fs.writeFileSync(perAnimPath, packGLB(gltf, binBuffer));
      else fs.writeFileSync(perAnimPath, JSON.stringify(gltf, null, 2), "utf8");
      files.push(perAnimPath);
    }
    return { format: fmt, files, splitAnimations: true, stats: lastStats };
  }

  const { gltf, binBuffer, stats } = buildGltfDocument(data, { ...opts, binary: fmt === "glb" });
  if (fmt === "glb") fs.writeFileSync(outputPath, packGLB(gltf, binBuffer));
  else fs.writeFileSync(outputPath, JSON.stringify(gltf, null, 2), "utf8");
  return { format: fmt, files: [outputPath], stats };
}
