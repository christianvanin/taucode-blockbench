import { autoPackUv } from "./uv-packer.js";
const EPS_PLANE = 0.004, EPS_AREA = 0.01, FACE_NAMES = ["north", "south", "east", "west", "up", "down"];
const getCubeBounds = (el) => { const inf = Number(el.inflate || 0), f = el.from || [0,0,0], t = el.to || [0,0,0]; return { x1: Math.min(f[0],t[0])-inf, y1: Math.min(f[1],t[1])-inf, z1: Math.min(f[2],t[2])-inf, x2: Math.max(f[0],t[0])+inf, y2: Math.max(f[1],t[1])+inf, z2: Math.max(f[2],t[2])+inf }; };
const getCubeVolume = (b) => Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1) * Math.max(0, b.z2 - b.z1);
const rectOverlap1D = (a1, a2, b1, b2) => Math.min(a2, b2) - Math.max(a1, b1);
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub = (a,b) => a.map((x,i) => x-b[i]);
const unit = [[1,0,0],[0,1,0],[0,0,1]];
const zero = [0,0,0];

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
  let zFighting = 0;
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
  return { clean: zFighting === 0 && uvOverlapIssues.length === 0 && uvBoundsIssues.length === 0 && degenerateIssues.length === 0, zFighting: zFighting, uvOverlap: uvOverlapIssues.length, uvOob: uvBoundsIssues.length, degenerate: degenerateIssues.length, fixedCoplanar, repacked };
}
