import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const FACE_ORDER = ["north", "east", "south", "west", "up", "down"];

export function createEmptyModel({ name = "model", modelFormat = "free", resolutionWidth = 64, resolutionHeight = 64 } = {}) {
  return {
    meta: { format_version: "4.10", model_format: modelFormat, box_uv: false },
    name, model_identifier: name.toLowerCase().replace(/[^a-z0-9_]/g, "_"),
    visible_box: [1, 1, 0], variable_placeholders: "", variable_placeholder_buttons: [], timeline_setups: [], unhandled_root_fields: {},
    resolution: { width: resolutionWidth, height: resolutionHeight },
    elements: [], outliner: [], textures: [], animations: [],
  };
}
export function loadModelFile(filePath) {
  if (!fs.existsSync(filePath)) throw new Error(`File not found: ${filePath}`);
  const model = JSON.parse(fs.readFileSync(filePath, "utf8"));
  if (!Array.isArray(model.elements)) model.elements = [];
  if (!Array.isArray(model.outliner)) model.outliner = [];
  if (!Array.isArray(model.textures)) model.textures = [];
  if (!Array.isArray(model.animations)) model.animations = [];
  if (!model.resolution) model.resolution = { width: 64, height: 64 };
  return model;
}
export function saveModelFile(filePath, model) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(model, null, 2), "utf8");
  return filePath;
}
export function findOutlinerGroup(outliner, nameOrUuid) {
  if (!Array.isArray(outliner)) return null;
  for (const node of outliner) {
    if (node && typeof node === "object") {
      if (node.uuid === nameOrUuid || node.name === nameOrUuid) return node;
      const found = findOutlinerGroup(node.children, nameOrUuid);
      if (found) return found;
    }
  }
  return null;
}
export function addGroup(model, { name, origin = [0, 0, 0], rotation = [0, 0, 0], parent = null, color = 0 }) {
  const existing = findOutlinerGroup(model.outliner, name);
  if (existing) { existing.origin = origin; existing.rotation = rotation; return existing; }
  const group = { name, origin, rotation, color, uuid: crypto.randomUUID(), export: true, mirror_uv: false, isOpen: true, locked: false, visibility: true, autouv: 0, children: [] };
  if (parent) {
    const p = findOutlinerGroup(model.outliner, parent);
    if (!p) throw new Error(`Parent group "${parent}" not found.`);
    p.children.push(group);
  } else model.outliner.push(group);
  return group;
}
export function addCubes(model, cubesInput, defaultGroup = null) {
  const created = [], resW = model.resolution.width || 64, resH = model.resolution.height || 64;
  for (const c of cubesInput) {
    const uuid = c.uuid || crypto.randomUUID();
    const from = [Number(c.from[0]), Number(c.from[1]), Number(c.from[2])];
    const to = [Number(c.to[0]), Number(c.to[1]), Number(c.to[2])];
    for (let i = 0; i < 3; i++) if (from[i] > to[i]) { const tmp = from[i]; from[i] = to[i]; to[i] = tmp; }
    const origin = c.origin || [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
    const faces = {};
    for (const fn of FACE_ORDER) {
      if (c.faces && c.faces[fn] === null) { faces[fn] = { uv: [0, 0, 0, 0], texture: null }; continue; }
      const fIn = c.faces && c.faces[fn];
      faces[fn] = { uv: (fIn && fIn.uv) || [0, 0, Math.min(16, resW), Math.min(16, resH)], texture: fIn && fIn.texture !== undefined ? fIn.texture : (c.texture !== undefined ? c.texture : 0), ...(fIn && fIn.rotation ? { rotation: fIn.rotation } : {}) };
    }
    const cube = { name: c.name || `cube_${model.elements.length + 1}`, box_uv: false, rescale: false, locked: false, from, to, inflate: Number(c.inflate || 0), autouv: 0, color: c.color || 0, origin, rotation: c.rotation || [0, 0, 0], faces, type: "cube", uuid };
    model.elements.push(cube);
    const groupName = c.group || defaultGroup;
    if (groupName) { let grp = findOutlinerGroup(model.outliner, groupName); if (!grp) grp = addGroup(model, { name: groupName, origin }); grp.children.push(uuid); }
    else model.outliner.push(uuid);
    created.push({ name: cube.name, uuid, group: groupName || null });
  }
  return created;
}
export function addMesh(model, { name, origin = [0, 0, 0], rotation = [0, 0, 0], vertices, faces, group = null }) {
  const uuid = crypto.randomUUID();
  const mesh = { name: name || `mesh_${model.elements.length + 1}`, type: "mesh", origin, rotation, vertices: vertices || {}, faces: faces || {}, uuid };
  model.elements.push(mesh);
  if (group) { let grp = findOutlinerGroup(model.outliner, group); if (!grp) grp = addGroup(model, { name: group, origin }); grp.children.push(uuid); }
  else model.outliner.push(uuid);
  return { name: mesh.name, uuid };
}
export function transformElements(model, { names = [], translate = [0, 0, 0], mirrorX = false, duplicate = false }) {
  const targets = model.elements.filter((el) => names.includes(el.name) || names.includes(el.uuid)), affected = [];
  for (const el of targets) {
    const item = duplicate ? JSON.parse(JSON.stringify(el)) : el;
    if (duplicate) { item.uuid = crypto.randomUUID(); item.name = `${el.name}_${mirrorX ? "mirrored" : "copy"}`; }
    if (item.type !== "mesh") {
      if (mirrorX) { const f0 = -item.to[0], t0 = -item.from[0]; item.from[0] = f0; item.to[0] = t0; item.origin[0] = -item.origin[0]; item.rotation[1] = -item.rotation[1]; item.rotation[2] = -item.rotation[2]; }
      for (let i = 0; i < 3; i++) { item.from[i] += translate[i] || 0; item.to[i] += translate[i] || 0; item.origin[i] += translate[i] || 0; }
    } else for (let i = 0; i < 3; i++) item.origin[i] += translate[i] || 0;
    if (duplicate) { model.elements.push(item); model.outliner.push(item.uuid); }
    affected.push({ name: item.name, uuid: item.uuid });
  }
  return affected;
}
export function inspectModel(model) {
  const summarize = (nodes) => (nodes || []).map((n) => typeof n === "string" ? (model.elements.find((e) => e.uuid === n) ? { type: model.elements.find((e) => e.uuid === n).type || "cube", name: model.elements.find((e) => e.uuid === n).name, uuid: n } : { uuid: n }) : { type: "group", name: n.name, uuid: n.uuid, origin: n.origin, rotation: n.rotation, children: summarize(n.children) });
  return {
    name: model.name, resolution: model.resolution,
    counts: { elements: model.elements.length, cubes: model.elements.filter((e) => e.type !== "mesh").length, meshes: model.elements.filter((e) => e.type === "mesh").length, textures: model.textures.length, animations: model.animations.length },
    textures: model.textures.map((t, i) => ({ index: i, name: t.name, width: t.width || model.resolution.width, height: t.height || model.resolution.height })),
    animations: model.animations.map((a) => ({ name: a.name, length: a.length, loop: a.loop, bones: Object.values(a.animators || {}).map((b) => b.name) })),
    outliner: summarize(model.outliner),
  };
}
export function mergeModels({ outputPath, name = "combined_model", parts = [] }) {
  const combined = createEmptyModel({ name });
  const animMap = new Map();
  for (let pIdx = 0; pIdx < parts.length; pIdx++) {
    const part = parts[pIdx], src = loadModelFile(part.filePath);
    const scale = Number(part.scale !== undefined ? part.scale : 1);
    const offset = Array.isArray(part.offset) ? part.offset : [0, 0, 0];
    const partRot = Array.isArray(part.rotation) ? part.rotation : [0, 0, 0];
    const texOffset = combined.textures.length;
    for (const tex of src.textures) {
      const clonedTex = JSON.parse(JSON.stringify(tex)), newIdx = combined.textures.length;
      clonedTex.id = String(newIdx); clonedTex.uuid = crypto.randomUUID(); clonedTex.particle = newIdx === 0;
      if (!clonedTex.uv_width) clonedTex.uv_width = clonedTex.width || src.resolution?.width || 64;
      if (!clonedTex.uv_height) clonedTex.uv_height = clonedTex.height || src.resolution?.height || 64;
      combined.textures.push(clonedTex);
    }
    const elemUuidMap = new Map(), boneUuidMap = new Map();
    for (const el of src.elements) {
      const cloned = JSON.parse(JSON.stringify(el)), newUuid = crypto.randomUUID();
      elemUuidMap.set(el.uuid, newUuid); cloned.uuid = newUuid;
      if (cloned.type === "mesh") {
        cloned.origin = [(cloned.origin?.[0] || 0) * scale + offset[0], (cloned.origin?.[1] || 0) * scale + offset[1], (cloned.origin?.[2] || 0) * scale + offset[2]];
        for (const vk of Object.keys(cloned.vertices || {})) cloned.vertices[vk] = cloned.vertices[vk].map((v) => v * scale);
        for (const fk of Object.keys(cloned.faces || {})) if (typeof cloned.faces[fk].texture === "number") cloned.faces[fk].texture += texOffset;
      } else {
        cloned.from = [cloned.from[0] * scale + offset[0], cloned.from[1] * scale + offset[1], cloned.from[2] * scale + offset[2]];
        cloned.to = [cloned.to[0] * scale + offset[0], cloned.to[1] * scale + offset[1], cloned.to[2] * scale + offset[2]];
        cloned.origin = [(cloned.origin?.[0] || 0) * scale + offset[0], (cloned.origin?.[1] || 0) * scale + offset[1], (cloned.origin?.[2] || 0) * scale + offset[2]];
        if (cloned.inflate) cloned.inflate *= scale;
        for (const fn of Object.keys(cloned.faces || {})) if (cloned.faces[fn] && typeof cloned.faces[fn].texture === "number") cloned.faces[fn].texture += texOffset;
      }
      combined.elements.push(cloned);
    }
    function cloneOutliner(nodes) {
      const out = [];
      for (const n of nodes || []) {
        if (typeof n === "string") { const m = elemUuidMap.get(n); if (m) out.push(m); }
        else if (n && typeof n === "object") {
          const newGid = crypto.randomUUID(); boneUuidMap.set(n.uuid, newGid);
          out.push({ ...JSON.parse(JSON.stringify(n)), uuid: newGid, origin: [(n.origin?.[0] || 0) * scale + offset[0], (n.origin?.[1] || 0) * scale + offset[1], (n.origin?.[2] || 0) * scale + offset[2]], children: cloneOutliner(n.children) });
        }
      }
      return out;
    }
    combined.outliner.push({ name: part.groupName || src.name || `part_${pIdx + 1}`, origin: [offset[0], offset[1], offset[2]], rotation: partRot, color: 0, uuid: crypto.randomUUID(), export: true, mirror_uv: false, isOpen: true, locked: false, visibility: true, autouv: 0, children: cloneOutliner(src.outliner) });
    for (const anim of src.animations || []) {
      const animName = anim.name || "animation";
      if (!animMap.has(animName)) { const ca = { ...JSON.parse(JSON.stringify(anim)), uuid: crypto.randomUUID(), animators: {} }; animMap.set(animName, ca); combined.animations.push(ca); }
      const targetAnim = animMap.get(animName);
      if ((anim.length || 0) > (targetAnim.length || 0)) targetAnim.length = anim.length;
      for (const [boneId, animator] of Object.entries(anim.animators || {})) {
        const clonedAnim = JSON.parse(JSON.stringify(animator));
        if (scale !== 1) for (const kf of clonedAnim.keyframes || []) if (kf.channel === "position") for (const dp of kf.data_points || []) { if (typeof dp.x === "number") dp.x *= scale; if (typeof dp.y === "number") dp.y *= scale; if (typeof dp.z === "number") dp.z *= scale; }
        targetAnim.animators[boneUuidMap.get(boneId) || boneId] = clonedAnim;
      }
    }
  }
  saveModelFile(outputPath, combined);
  return { outputPath, mergedParts: parts.length, totalElements: combined.elements.length, totalTextures: combined.textures.length, totalAnimations: combined.animations.length };
}
export function exportModelToObj(model, objPath) {
  const lines = [`# Exported from TauCode Blockbench 3D Studio`, `o ${model.name || "model"}`]; let vOff = 1; const S = 1 / 16;
  for (const el of model.elements) {
    if (el.type === "mesh") continue;
    const inf = Number(el.inflate || 0), x1 = (el.from[0] - inf) * S, y1 = (el.from[1] - inf) * S, z1 = (el.from[2] - inf) * S, x2 = (el.to[0] + inf) * S, y2 = (el.to[1] + inf) * S, z2 = (el.to[2] + inf) * S;
    lines.push(`g ${el.name || "cube"}`);
    for (const v of [[x1,y1,z1],[x2,y1,z1],[x2,y2,z1],[x1,y2,z1],[x1,y1,z2],[x2,y1,z2],[x2,y2,z2],[x1,y2,z2]]) lines.push(`v ${v[0].toFixed(5)} ${v[1].toFixed(5)} ${v[2].toFixed(5)}`);
    for (const q of [[0,3,2,1],[4,5,6,7],[1,2,6,5],[0,4,7,3],[3,7,6,2],[0,1,5,4]]) lines.push(`f ${q[0]+vOff} ${q[1]+vOff} ${q[2]+vOff} ${q[3]+vOff}`);
    vOff += 8;
  }
  const dir = path.dirname(objPath); if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(objPath, lines.join("\n") + "\n", "utf8");
  return objPath;
}
