import { autoPackUv } from "./uv-packer.js";
const EPS_PLANE = 0.004, EPS_AREA = 0.01, FACE_NAMES = ["north", "south", "east", "west", "up", "down"];
const getCubeBounds = (el) => { const inf = Number(el.inflate || 0), f = el.from || [0,0,0], t = el.to || [0,0,0]; return { x1: Math.min(f[0],t[0])-inf, y1: Math.min(f[1],t[1])-inf, z1: Math.min(f[2],t[2])-inf, x2: Math.max(f[0],t[0])+inf, y2: Math.max(f[1],t[1])+inf, z2: Math.max(f[2],t[2])+inf }; };
const getCubeVolume = (b) => Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1) * Math.max(0, b.z2 - b.z1);
const rectOverlap1D = (a1, a2, b1, b2) => Math.min(a2, b2) - Math.max(a1, b1);
function getAxisAlignedFaces(el) {
  const rot = el.rotation || [0,0,0]; if (Math.abs(rot[0]) > 0.01 || Math.abs(rot[1]) > 0.01 || Math.abs(rot[2]) > 0.01) return [];
  const b = getCubeBounds(el);
  return [
    { axis: "x", coord: b.x1, u1: b.y1, u2: b.y2, v1: b.z1, v2: b.z2, face: "west", sign: -1 },
    { axis: "x", coord: b.x2, u1: b.y1, u2: b.y2, v1: b.z1, v2: b.z2, face: "east", sign: 1 },
    { axis: "y", coord: b.y1, u1: b.x1, u2: b.x2, v1: b.z1, v2: b.z2, face: "down", sign: -1 },
    { axis: "y", coord: b.y2, u1: b.x1, u2: b.x2, v1: b.z1, v2: b.z2, face: "up", sign: 1 },
    { axis: "z", coord: b.z1, u1: b.x1, u2: b.x2, v1: b.y1, v2: b.y2, face: "north", sign: -1 },
    { axis: "z", coord: b.z2, u1: b.x1, u2: b.x2, v1: b.y1, v2: b.y2, face: "south", sign: 1 },
  ];
}
export function auditModel(model, { fix = false, fixUv = false } = {}) {
  const cubes = (model.elements || []).filter((e) => e.type !== "mesh");
  const zFightingIssues = [], uvOverlapIssues = [], uvBoundsIssues = [], degenerateIssues = [];
  let fixedCoplanar = 0;
  for (const el of cubes) { const b = getCubeBounds(el); if (b.x2 - b.x1 < 1e-4 && b.y2 - b.y1 < 1e-4 && b.z2 - b.z1 < 1e-4) degenerateIssues.push({ element: el.name }); }
  const faceCache = cubes.map((c) => ({ el: c, bounds: getCubeBounds(c), faces: getAxisAlignedFaces(c) }));
  for (let i = 0; i < faceCache.length; i++) for (let j = i + 1; j < faceCache.length; j++) {
    const A = faceCache[i], B = faceCache[j];
    for (const fa of A.faces) {
      if (A.el.faces?.[fa.face]?.texture === null) continue;
      for (const fb of B.faces) {
        if (fa.axis !== fb.axis || fa.sign !== fb.sign || B.el.faces?.[fb.face]?.texture === null) continue;
        if (Math.abs(fa.coord - fb.coord) <= EPS_PLANE) {
          const ovU = rectOverlap1D(fa.u1, fa.u2, fb.u1, fb.u2), ovV = rectOverlap1D(fa.v1, fa.v2, fb.v1, fb.v2);
          if (ovU > EPS_AREA && ovV > EPS_AREA) {
            zFightingIssues.push({ cubeA: A.el.name, cubeB: B.el.name, face: fa.face });
            if (fix) {
              const target = getCubeVolume(A.bounds) <= getCubeVolume(B.bounds) ? A.el : B.el;
              const idx = fa.axis === "x" ? 0 : fa.axis === "y" ? 1 : 2, delta = 0.015 * fa.sign;
              if (fa.sign > 0) target.to[idx] = Number((target.to[idx] + delta).toFixed(4)); else target.from[idx] = Number((target.from[idx] + delta).toFixed(4));
              fixedCoplanar++;
            }
          }
        }
      }
    }
  }
  const resW = model.resolution?.width || 64, resH = model.resolution?.height || 64, uvRects = new Map();
  for (const el of cubes) for (const fn of FACE_NAMES) {
    const f = el.faces?.[fn]; if (!f || f.texture === null || !Array.isArray(f.uv) || f.uv.length < 4) continue;
    const u1 = Math.min(f.uv[0], f.uv[2]), v1 = Math.min(f.uv[1], f.uv[3]), u2 = Math.max(f.uv[0], f.uv[2]), v2 = Math.max(f.uv[1], f.uv[3]);
    if (u1 < -0.01 || v1 < -0.01 || u2 > resW + 0.01 || v2 > resH + 0.01) uvBoundsIssues.push({ element: el.name, face: fn });
    const k = String(f.texture); if (!uvRects.has(k)) uvRects.set(k, []); uvRects.get(k).push({ element: el.name, face: fn, u1, v1, u2, v2 });
  }
  for (const [k, list] of uvRects.entries()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    if (rectOverlap1D(list[i].u1, list[i].u2, list[j].u1, list[j].u2) > 0.05 && rectOverlap1D(list[i].v1, list[i].v2, list[j].v1, list[j].v2) > 0.05) {
      if (uvOverlapIssues.length < 50) uvOverlapIssues.push({ texture: k, faceA: `${list[i].element}.${list[i].face}`, faceB: `${list[j].element}.${list[j].face}` });
    }
  }
  let repacked = null;
  if (fixUv && (uvOverlapIssues.length > 0 || uvBoundsIssues.length > 0)) repacked = autoPackUv(model, { padding: 1 });
  return { clean: zFightingIssues.length === 0 && uvOverlapIssues.length === 0 && uvBoundsIssues.length === 0 && degenerateIssues.length === 0, zFighting: zFightingIssues.length, uvOverlap: uvOverlapIssues.length, uvOob: uvBoundsIssues.length, degenerate: degenerateIssues.length, fixedCoplanar, repacked };
}
