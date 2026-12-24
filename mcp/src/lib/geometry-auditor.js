import { autoPackUv } from "./uv-packer.js";
const EPS_PLANE = 0.004, EPS_AREA = 0.01, FACE_NAMES = ["north", "south", "east", "west", "up", "down"];
const getCubeBounds = (el) => { const inf = Number(el.inflate || 0), f = el.from || [0,0,0], t = el.to || [0,0,0]; return { x1: Math.min(f[0],t[0])-inf, y1: Math.min(f[1],t[1])-inf, z1: Math.min(f[2],t[2])-inf, x2: Math.max(f[0],t[0])+inf, y2: Math.max(f[1],t[1])+inf, z2: Math.max(f[2],t[2])+inf }; };
const getCubeVolume = (b) => Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1) * Math.max(0, b.z2 - b.z1);
const rectOverlap1D = (a1, a2, b1, b2) => Math.min(a2, b2) - Math.max(a1, b1);
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub = (a,b) => a.map((x,i) => x-b[i]);
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const unit = [[1,0,0],[0,1,0],[0,0,1]];
const zero = [0,0,0];

function transformWorldPoint(pt, nodes) {
  let p = pt.slice();
  for (const node of nodes) {
    const pivot = node.origin || zero;
    for (let k = 0; k < 3; k++) {
      const angle = ((node.rotation?.[k] || 0) * Math.PI) / 180;
      if (!angle) continue;
      const c = Math.cos(angle), s = Math.sin(angle), i = (k + 1) % 3, j = (k + 2) % 3;
      const rel = sub(p, pivot);
      const out = rel.slice();
      out[i] = c * rel[i] - s * rel[j];
      out[j] = s * rel[i] + c * rel[j];
      p = [out[0] + pivot[0], out[1] + pivot[1], out[2] + pivot[2]];
    }
  }
  return p;
}

function triBbox(a, b, c) {
  return [
    Math.min(a[0], b[0], c[0]), Math.max(a[0], b[0], c[0]),
    Math.min(a[1], b[1], c[1]), Math.max(a[1], b[1], c[1]),
    Math.min(a[2], b[2], c[2]), Math.max(a[2], b[2], c[2]),
  ];
}

function bboxHit(a, b, eps = EPS_PLANE) {
  return (
    a[0] <= b[1] + eps && a[1] >= b[0] - eps &&
    a[2] <= b[3] + eps && a[3] >= b[2] - eps &&
    a[4] <= b[5] + eps && a[5] >= b[4] - eps
  );
}

function orderQuadPts(pts) {
  if (pts.length !== 4) return pts;
  const [p0, p1, p2, p3] = pts;
  const n1 = cross(sub(p1, p0), sub(p2, p0));
  const n2 = cross(sub(p2, p0), sub(p3, p0));
  if (dot(n1, n2) >= 0) return pts;
  const n1b = cross(sub(p1, p0), sub(p3, p0));
  const n2b = cross(sub(p3, p0), sub(p2, p0));
  return dot(n1b, n2b) >= 0 ? [p0, p1, p3, p2] : [p0, p2, p1, p3];
}

function buildWorldMeshAudit(el, ancestors) {
  const origin = el.origin || zero;
  const verts = el.vertices || {};
  const chain = [el, ...ancestors];
  const worldVerts = {};
  const usedVerts = new Set();
  for (const [vid, co] of Object.entries(verts)) {
    worldVerts[vid] = transformWorldPoint([co[0] + origin[0], co[1] + origin[1], co[2] + origin[2]], chain);
  }
  const tris = [];
  const seenFaces = new Set();
  let duplicateFaces = 0;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const f of Object.values(el.faces || {})) {
    if (!f || !Array.isArray(f.vertices) || f.vertices.length < 3 || f.texture === null) continue;
    const pts = [];
    for (const vid of f.vertices) {
      if (!worldVerts[vid]) continue;
      usedVerts.add(vid);
      pts.push(worldVerts[vid]);
    }
    if (pts.length < 3) continue;
    const fKey = pts.map((p) => p.map((v) => Math.round(v * 200)).join(",")).sort().join("|");
    if (seenFaces.has(fKey)) duplicateFaces++;
    else seenFaces.add(fKey);
    const ordered = orderQuadPts(pts);
    for (let k = 1; k < ordered.length - 1; k++) {
      const a = ordered[0], b = ordered[k], c = ordered[k + 1];
      const n = cross(sub(b, a), sub(c, a));
      const len = Math.hypot(n[0], n[1], n[2]);
      if (len < 1e-7) continue;
      const normal = [n[0] / len, n[1] / len, n[2] / len];
      const planeD = dot(normal, a);
      const tb = triBbox(a, b, c);
      minX = Math.min(minX, tb[0]); maxX = Math.max(maxX, tb[1]);
      minY = Math.min(minY, tb[2]); maxY = Math.max(maxY, tb[3]);
      minZ = Math.min(minZ, tb[4]); maxZ = Math.max(maxZ, tb[5]);
      tris.push({ a, b, c, normal, planeD, bbox: tb });
    }
  }
  const orphanVertIds = Object.keys(verts).filter((vid) => !usedVerts.has(vid));
  const bbox = Number.isFinite(minX) ? [minX, maxX, minY, maxY, minZ, maxZ] : [0, 0, 0, 0, 0, 0];
  return { el, name: el.name || el.uuid, tris, bbox, duplicateFaces, orphanVertIds };
}

function buildBoxWorldTriangles(box) {
  const tris = [];
  for (const f of box.faces) {
    const e0 = f.edges[0], e1 = f.edges[1];
    const p = (s0, s1) => [
      f.pos[0] + e0.axis[0] * e0.half * s0 + e1.axis[0] * e1.half * s1,
      f.pos[1] + e0.axis[1] * e0.half * s0 + e1.axis[1] * e1.half * s1,
      f.pos[2] + e0.axis[2] * e0.half * s0 + e1.axis[2] * e1.half * s1,
    ];
    const c0 = p(-1, -1), c1 = p(1, -1), c2 = p(1, 1), c3 = p(-1, 1);
    const planeD = dot(f.normal, f.pos);
    tris.push({ a: c0, b: c1, c: c2, normal: f.normal, planeD, bbox: triBbox(c0, c1, c2) });
    tris.push({ a: c0, b: c2, c: c3, normal: f.normal, planeD, bbox: triBbox(c0, c2, c3) });
  }
  const bbox = [
    box.center[0] - box.extent[0], box.center[0] + box.extent[0],
    box.center[1] - box.extent[1], box.center[1] + box.extent[1],
    box.center[2] - box.extent[2], box.center[2] + box.extent[2],
  ];
  return { name: box.el.name || box.el.uuid, tris, bbox };
}

function coplanarTriPairDist(t1, t2, planeEps = 0.015) {
  if (!bboxHit(t1.bbox, t2.bbox, planeEps)) return -1;
  const nd = Math.abs(dot(t1.normal, t2.normal));
  if (nd < 0.995) return -1;
  const dA = Math.abs(dot(t1.normal, t2.a) - t1.planeD);
  if (dA > planeEps) return -1;
  const dB = Math.abs(dot(t1.normal, t2.b) - t1.planeD);
  if (dB > planeEps) return -1;
  const dC = Math.abs(dot(t1.normal, t2.c) - t1.planeD);
  if (dC > planeEps) return -1;
  const ovX = Math.min(t1.bbox[1], t2.bbox[1]) - Math.max(t1.bbox[0], t2.bbox[0]);
  const ovY = Math.min(t1.bbox[3], t2.bbox[3]) - Math.max(t1.bbox[2], t2.bbox[2]);
  const ovZ = Math.min(t1.bbox[5], t2.bbox[5]) - Math.max(t1.bbox[4], t2.bbox[4]);
  const axesOverlapping = (ovX > EPS_AREA ? 1 : 0) + (ovY > EPS_AREA ? 1 : 0) + (ovZ > EPS_AREA ? 1 : 0);
  if (axesOverlapping < 2) return -1;
  return Math.max(dA, dB, dC);
}

// Blockbench stores all pivots in model coordinates. Apply child rotations first.
function worldBox(el, ancestors) {
  const bounds = getCubeBounds(el);
  const lo = [bounds.x1,bounds.y1,bounds.z1];
  const hi = [bounds.x2,bounds.y2,bounds.z2];
  const half = sub(hi,lo).map(x => x/2);
  let center = lo.map((x,i) => x+half[i]);
  let axes = unit;
  let rotated = false;
  for (const node of [el,...ancestors]) {
    const pivot = node.origin || zero;
    for (let k=0;k<3;k++) {
      const angle = (node.rotation?.[k] || 0)*Math.PI/180;
      if (!angle) continue;
      rotated = true;
      const c=Math.cos(angle), s=Math.sin(angle), i=(k+1)%3, j=(k+2)%3;
      const turn = v => {
        const out = v.slice();
        out[i]=c*v[i]-s*v[j];
        out[j]=s*v[i]+c*v[j];
        return out;
      };
      center=turn(sub(center,pivot)).map((x,n)=>x+pivot[n]);
      axes=axes.map(turn);
    }
  }
  const faces=[];
  for (let k=0;k<3;k++) for (const sign of [-1,1]) {
    const name=[["west","east"],["down","up"],["north","south"]][k][sign>0?1:0];
    if (el.faces?.[name]?.texture===null) continue;
    const normal=axes[k].map(x=>x*sign);
    const pos=center.map((x,i)=>x+normal[i]*half[k]);
    const edges=[(k+1)%3,(k+2)%3].map(i=>({axis:axes[i],half:half[i]}));
    faces.push({k,sign,normal,pos,edges});
  }
  const extent=unit.map(u=>axes.reduce((sum,v,i)=>sum+Math.abs(dot(u,v))*half[i],0));
  return {el, bounds, rotated, center, extent, faces};
}

function parentChains(model) {
  const groups=new Map((model.groups || []).map(g=>[g.uuid,g]));
  const paths=new Map();
  function walk(items, parents) {
    for (const item of items) {
      if (typeof item==="string") paths.set(item,parents);
      else if (item?.children) walk(item.children,[groups.get(item.uuid) || item,...parents]);
    }
  }
  walk(model.outliner || [],[]);
  return paths;
}

// Test coplanar, same-facing rectangles on both pairs of separating axes.
function overlaps(a,b) {
  if (dot(a.normal,b.normal)<1-1e-10) return false;
  const delta=sub(a.pos,b.pos);
  const radius=(face,u)=>face.edges.reduce((r,e)=>r+e.half*Math.abs(dot(e.axis,u)),0);
  if (Math.abs(dot(delta,a.normal))+radius(b,a.normal)>EPS_PLANE) return false;
  for (const {axis} of [...a.edges,...b.edges]) {
    const r=radius(a,axis), s=radius(b,axis);
    if (Math.min(2*r,2*s,r+s-Math.abs(dot(delta,axis)))<=EPS_AREA) return false;
  }
  return true;
}

export function auditModel(model, { fix = false, fixUv = false } = {}) {
  const cubes = (model.elements || []).filter((e) => e.type !== "mesh");
  const meshes = (model.elements || []).filter((e) => e.type === "mesh");
  let zFighting = 0;
  let meshZFighting = 0;
  let duplicateMeshFaces = 0;
  let orphanVertices = 0;
  let prunedOrphanVertices = 0;
  const coplanarPairMap = new Map();
  const recordPair = (nameA, nameB, dist = 0) => {
    const key = nameA <= nameB ? `${nameA}\0${nameB}` : `${nameB}\0${nameA}`;
    const prev = coplanarPairMap.get(key);
    if (prev) {
      prev.count++;
      if (dist < prev.minDist) prev.minDist = Number(dist.toFixed(4));
    } else if (coplanarPairMap.size < 40) {
      coplanarPairMap.set(key, { a: nameA, b: nameB, count: 1, minDist: Number(dist.toFixed(4)) });
    }
  };

  const uvOverlapIssues = [], uvBoundsIssues = [], degenerateIssues = [];
  let fixedCoplanar = 0;
  for (const el of cubes) { const b = getCubeBounds(el); if (b.x2 - b.x1 < 1e-4 && b.y2 - b.y1 < 1e-4 && b.z2 - b.z1 < 1e-4) degenerateIssues.push({ element: el.name }); }
  const parents=parentChains(model);
  const boxes=cubes.map(c=>worldBox(c,parents.get(c.uuid || c.name) || []));
  const touched=new Set();
  for (let i=0;i<boxes.length;i++) for (let j=i+1;j<boxes.length;j++) {
    const a=boxes[i], b=boxes[j];
    if (a.center.some((x,k)=>Math.abs(x-b.center[k])>a.extent[k]+b.extent[k]+EPS_PLANE)) continue;
    for (const fa of a.faces) for (const fb of b.faces) {
      if (!overlaps(fa,fb)) continue;
      zFighting++;
      recordPair(a.el.name || a.el.uuid, b.el.name || b.el.uuid, 0);
      // Automatic nudges only apply to unrotated boxes, once per face.
      if (!fix || a.rotated || b.rotated) continue;
      const pickA=getCubeVolume(a.bounds)<=getCubeVolume(b.bounds);
      const el=pickA?a.el:b.el;
      const key=[pickA?i:j,fa.k,fa.sign].join("/");
      if (touched.has(key)) continue;
      touched.add(key);
      const k=fa.k;
      const side=(el.to[k]>=el.from[k])===(fa.sign>0)?el.to:el.from;
      side[k]=Number((side[k]+0.015*fa.sign).toFixed(4));
      fixedCoplanar++;
    }
  }

  // Mesh auditing: coplanar triangle Z-fighting (mesh<->mesh and mesh<->cube), duplicate faces, orphan vertices, and UV bounds.
  if (meshes.length > 0) {
    const meshAudits = meshes.map((m) => buildWorldMeshAudit(m, parents.get(m.uuid || m.name) || []));
    for (const ma of meshAudits) {
      if (ma.tris.length === 0) degenerateIssues.push({ element: ma.name });
      duplicateMeshFaces += ma.duplicateFaces;
      orphanVertices += ma.orphanVertIds.length;
      if (fix && ma.orphanVertIds.length > 0) {
        for (const vid of ma.orphanVertIds) {
          delete ma.el.vertices[vid];
          prunedOrphanVertices++;
        }
      }
    }
    const MAX_TRI_CHECKS = 400000;
    let triChecks = 0;
    // Mesh <-> Mesh coplanar checks
    outerMM: for (let i = 0; i < meshAudits.length; i++) {
      const m1 = meshAudits[i];
      for (let j = i + 1; j < meshAudits.length; j++) {
        const m2 = meshAudits[j];
        if (!bboxHit(m1.bbox, m2.bbox, 0.02)) continue;
        for (const t1 of m1.tris) {
          for (const t2 of m2.tris) {
            if (++triChecks > MAX_TRI_CHECKS) break outerMM;
            const d = coplanarTriPairDist(t1, t2, 0.015);
            if (d >= 0) {
              meshZFighting++;
              zFighting++;
              recordPair(m1.name, m2.name, d);
            }
          }
        }
      }
    }
    // Mesh <-> Cube coplanar checks
    if (boxes.length > 0 && triChecks <= MAX_TRI_CHECKS) {
      const boxTris = boxes.map((b) => buildBoxWorldTriangles(b));
      outerMC: for (const ma of meshAudits) {
        for (const bt of boxTris) {
          if (!bboxHit(ma.bbox, bt.bbox, 0.02)) continue;
          for (const t1 of ma.tris) {
            for (const t2 of bt.tris) {
              if (++triChecks > MAX_TRI_CHECKS) break outerMC;
              const d = coplanarTriPairDist(t1, t2, 0.015);
              if (d >= 0) {
                meshZFighting++;
                zFighting++;
                recordPair(ma.name, bt.name, d);
              }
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
  for (const el of meshes) {
    for (const [fid, f] of Object.entries(el.faces || {})) {
      if (!f || f.texture === null || !f.uv) continue;
      const texMeta = typeof f.texture === "number" ? model.textures?.[f.texture] : null;
      const tw = (texMeta && (texMeta.uv_width || texMeta.width)) || resW;
      const th = (texMeta && (texMeta.uv_height || texMeta.height)) || resH;
      for (const uvPt of Object.values(f.uv)) {
        if (!Array.isArray(uvPt) || uvPt.length < 2) continue;
        if (uvPt[0] < -0.01 || uvPt[1] < -0.01 || uvPt[0] > tw + 0.01 || uvPt[1] > th + 0.01) {
          if (uvBoundsIssues.length < 50) uvBoundsIssues.push({ element: el.name, face: fid });
          break;
        }
      }
    }
  }
  for (const [k, list] of uvRects.entries()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    if (rectOverlap1D(list[i].u1, list[i].u2, list[j].u1, list[j].u2) > 0.05 && rectOverlap1D(list[i].v1, list[i].v2, list[j].v1, list[j].v2) > 0.05) {
      if (uvOverlapIssues.length < 50) uvOverlapIssues.push({ texture: k, faceA: `${list[i].element}.${list[i].face}`, faceB: `${list[j].element}.${list[j].face}` });
    }
  }
  let repacked = null;
  if (fixUv && (uvOverlapIssues.length > 0 || uvBoundsIssues.length > 0)) repacked = autoPackUv(model, { padding: 1 });
  const coplanarPairs = [...coplanarPairMap.values()].sort((a, b) => b.count - a.count).slice(0, 30);
  return {
    clean: zFighting === 0 && duplicateMeshFaces === 0 && uvOverlapIssues.length === 0 && uvBoundsIssues.length === 0 && degenerateIssues.length === 0,
    zFighting,
    meshZFighting,
    duplicateMeshFaces,
    orphanVertices,
    prunedOrphanVertices,
    coplanarPairs,
    uvOverlap: uvOverlapIssues.length,
    uvOob: uvBoundsIssues.length,
    degenerate: degenerateIssues.length,
    fixedCoplanar,
    repacked,
  };
}
