const FACE_ORDER = ["north", "south", "east", "west", "up", "down"];
function getFacePixelSize(cube, faceName, texelDensity = 1) {
  const f = cube.from || [0, 0, 0], t = cube.to || [1, 1, 1];
  const dx = Math.abs(t[0] - f[0]), dy = Math.abs(t[1] - f[1]), dz = Math.abs(t[2] - f[2]);
  const [w, h] = faceName === "north" || faceName === "south" ? [dx, dy] : faceName === "east" || faceName === "west" ? [dz, dy] : [dx, dz];
  return { w: Math.max(1, Math.ceil(w * texelDensity)), h: Math.max(1, Math.ceil(h * texelDensity)) };
}
function nextPowerOfTwo(v) { let p = 16; while (p < v && p < 2048) p *= 2; return p; }
function tryPack(rects, atlasSize, padding) {
  let cx = padding, cy = padding, rh = 0; const out = [];
  for (const r of rects) {
    if (cx + r.w + padding > atlasSize) { cx = padding; cy += rh + padding; rh = 0; }
    if (cy + r.h + padding > atlasSize) return null;
    out.push({ ...r, u1: cx, v1: cy, u2: cx + r.w, v2: cy + r.h });
    cx += r.w + padding; if (r.h > rh) rh = r.h;
  }
  return out;
}
export function autoPackUv(model, { textureIndex = 0, padding = 1, texelDensity = 1 } = {}) {
  const rects = [];
  for (const el of Array.isArray(model.elements) ? model.elements : []) {
    if (el.type === "mesh") continue;
    if (!el.faces) el.faces = {};
    for (const faceName of FACE_ORDER) {
      const f = el.faces[faceName];
      if (f && f.texture === null) continue;
      rects.push({ el, faceName, ...getFacePixelSize(el, faceName, texelDensity) });
    }
  }
  rects.sort((a, b) => b.h - a.h || b.w - a.w);
  let atlasSize = nextPowerOfTwo(Math.max((model.resolution && model.resolution.width) || 16, (model.resolution && model.resolution.height) || 16));
  let placements = null;
  while (atlasSize <= 2048) { placements = tryPack(rects, atlasSize, padding); if (placements) break; atlasSize *= 2; }
  if (!placements) throw new Error("Cannot pack UVs within 2048x2048.");
  model.resolution = { width: atlasSize, height: atlasSize };
  for (const p of placements) {
    if (!p.el.faces[p.faceName]) p.el.faces[p.faceName] = {};
    p.el.faces[p.faceName].uv = [p.u1, p.v1, p.u2, p.v2];
    p.el.faces[p.faceName].texture = textureIndex;
  }
  return { atlasSize, packedFaces: placements.length, padding, texelDensity };
}
