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
function removeUuidFromOutliner(nodes, uuidSet) {
  if (!Array.isArray(nodes)) return [];
  const out = [];
  for (const n of nodes) {
    if (typeof n === "string") {
      if (!uuidSet.has(n)) out.push(n);
    } else if (n && typeof n === "object") {
      if (uuidSet.has(n.uuid)) continue;
      n.children = removeUuidFromOutliner(n.children, uuidSet);
      out.push(n);
    }
  }
  return out;
}

function collectGroupDescendantUuids(node, out = new Set()) {
  if (!node || typeof node !== "object") return out;
  if (node.uuid) out.add(node.uuid);
  for (const c of node.children || []) {
    if (typeof c === "string") out.add(c);
    else if (c && typeof c === "object") collectGroupDescendantUuids(c, out);
  }
  return out;
}

function rotatePointAround(pt, pivot, rotDeg) {
  let x = pt[0] - pivot[0], y = pt[1] - pivot[1], z = pt[2] - pivot[2];
  const d2r = Math.PI / 180;
  const rx = (rotDeg?.[0] || 0) * d2r, ry = (rotDeg?.[1] || 0) * d2r, rz = (rotDeg?.[2] || 0) * d2r;
  if (rx) { const c = Math.cos(rx), s = Math.sin(rx); [y, z] = [c * y - s * z, s * y + c * z]; }
  if (ry) { const c = Math.cos(ry), s = Math.sin(ry); [x, z] = [c * x + s * z, -s * x + c * z]; }
  if (rz) { const c = Math.cos(rz), s = Math.sin(rz); [x, y] = [c * x - s * y, s * x + c * y]; }
  return [x + pivot[0], y + pivot[1], z + pivot[2]];
}

function getParentMap(model) {
  const groups = new Map((model.groups || []).map((g) => [g.uuid, g]));
  const chains = new Map();
  const groupPaths = new Map();
  function walk(nodes, chain, pathStr) {
    for (const n of nodes || []) {
      if (typeof n === "string") {
        chains.set(n, chain);
        groupPaths.set(n, pathStr);
      } else if (n && typeof n === "object") {
        const meta = (n.uuid && groups.get(n.uuid)) || n;
        const name = meta.name || n.name || "?";
        const nextPath = pathStr ? `${pathStr}/${name}` : name;
        walk(n.children, [meta, ...chain], nextPath);
      }
    }
  }
  walk(model.outliner || [], [], "");
  return { chains, groupPaths };
}

function computeElementWorldBbox(el, ancestors) {
  const chain = [el, ...(ancestors || [])];
  const transformPt = (p) => {
    let cur = p.slice();
    for (const node of chain) {
      if (node.rotation && (node.rotation[0] || node.rotation[1] || node.rotation[2])) {
        cur = rotatePointAround(cur, node.origin || [0, 0, 0], node.rotation);
      }
    }
    return cur;
  };
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const addPt = (p) => {
    const wp = transformPt(p);
    if (wp[0] < minX) minX = wp[0]; if (wp[0] > maxX) maxX = wp[0];
    if (wp[1] < minY) minY = wp[1]; if (wp[1] > maxY) maxY = wp[1];
    if (wp[2] < minZ) minZ = wp[2]; if (wp[2] > maxZ) maxZ = wp[2];
  };
  if (el.type === "mesh") {
    const o = el.origin || [0, 0, 0];
    for (const v of Object.values(el.vertices || {})) addPt([v[0] + o[0], v[1] + o[1], v[2] + o[2]]);
  } else {
    const inf = Number(el.inflate || 0);
    const f = el.from || [0, 0, 0], t = el.to || [0, 0, 0];
    const x1 = Math.min(f[0], t[0]) - inf, x2 = Math.max(f[0], t[0]) + inf;
    const y1 = Math.min(f[1], t[1]) - inf, y2 = Math.max(f[1], t[1]) + inf;
    const z1 = Math.min(f[2], t[2]) - inf, z2 = Math.max(f[2], t[2]) + inf;
    for (const x of [x1, x2]) for (const y of [y1, y2]) for (const z of [z1, z2]) addPt([x, y, z]);
  }
  if (!Number.isFinite(minX)) return { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0], center: [0, 0, 0] };
  const r3 = (v) => Math.round(v * 1000) / 1000;
  return {
    min: [r3(minX), r3(minY), r3(minZ)],
    max: [r3(maxX), r3(maxY), r3(maxZ)],
    size: [r3(maxX - minX), r3(maxY - minY), r3(maxZ - minZ)],
    center: [r3((minX + maxX) / 2), r3((minY + maxY) / 2), r3((minZ + maxZ) / 2)],
  };
}

export function deleteElements(model, { names = [] } = {}) {
  const nameSet = new Set((names || []).map((n) => String(n)));
  const removedElementUuids = new Set();
  const removedGroupUuids = new Set();
  const removedNames = [];

  for (const el of model.elements) {
    if (nameSet.has(el.name) || nameSet.has(el.uuid)) {
      removedElementUuids.add(el.uuid);
      removedNames.push(el.name || el.uuid);
    }
  }
  const walkGroups = (nodes) => {
    for (const n of nodes || []) {
      if (n && typeof n === "object") {
        if (nameSet.has(n.name) || nameSet.has(n.uuid)) {
          const desc = collectGroupDescendantUuids(n);
          for (const id of desc) {
            removedElementUuids.add(id);
            removedGroupUuids.add(id);
          }
          removedNames.push(`group:${n.name || n.uuid}`);
        } else {
          walkGroups(n.children);
        }
      }
    }
  };
  walkGroups(model.outliner);

  const allRemoved = new Set([...removedElementUuids, ...removedGroupUuids]);
  const before = model.elements.length;
  model.elements = model.elements.filter((el) => !allRemoved.has(el.uuid));
  model.outliner = removeUuidFromOutliner(model.outliner, allRemoved);
  if (Array.isArray(model.groups)) {
    model.groups = model.groups.filter((g) => !allRemoved.has(g.uuid));
  }
  return { deletedElements: before - model.elements.length, removed: removedNames };
}

export function editElement(
  model,
  {
    name,
    newName,
    from,
    to,
    origin,
    rotation,
    inflate,
    group,
    visibility,
    texture,
    vertices,
    removeVertices,
    faces,
    removeFaces,
    replaceGeometry = false,
  } = {},
) {
  const el = model.elements.find((e) => e.name === name || e.uuid === name);
  if (!el) throw new Error(`Element "${name}" not found.`);
  if (newName !== undefined) el.name = String(newName);
  if (origin !== undefined) el.origin = [Number(origin[0]), Number(origin[1]), Number(origin[2])];
  if (rotation !== undefined) el.rotation = [Number(rotation[0]), Number(rotation[1]), Number(rotation[2])];
  if (visibility !== undefined) el.visibility = Boolean(visibility);

  if (el.type === "mesh") {
    if (replaceGeometry) {
      el.vertices = vertices ? JSON.parse(JSON.stringify(vertices)) : {};
      el.faces = faces ? JSON.parse(JSON.stringify(faces)) : {};
    } else {
      if (!el.vertices) el.vertices = {};
      if (!el.faces) el.faces = {};
      if (vertices && typeof vertices === "object") {
        for (const [vk, co] of Object.entries(vertices)) {
          el.vertices[vk] = [Number(co[0]), Number(co[1]), Number(co[2])];
        }
      }
      if (Array.isArray(removeVertices)) {
        const delV = new Set(removeVertices);
        for (const vk of delV) delete el.vertices[vk];
        for (const [fk, f] of Object.entries(el.faces)) {
          if (Array.isArray(f?.vertices) && f.vertices.some((v) => delV.has(v))) delete el.faces[fk];
        }
      }
      if (faces && typeof faces === "object") {
        for (const [fk, fVal] of Object.entries(faces)) {
          if (fVal === null) delete el.faces[fk];
          else el.faces[fk] = JSON.parse(JSON.stringify(fVal));
        }
      }
      if (Array.isArray(removeFaces)) {
        for (const fk of removeFaces) delete el.faces[fk];
      }
      if (texture !== undefined) {
        for (const f of Object.values(el.faces)) {
          if (f && f.texture !== null) f.texture = texture;
        }
      }
      // Prune orphan vertices when faces were removed
      if (Array.isArray(removeFaces) && removeFaces.length > 0) {
        const used = new Set();
        for (const f of Object.values(el.faces)) for (const v of f?.vertices || []) used.add(v);
        for (const vk of Object.keys(el.vertices)) if (!used.has(vk)) delete el.vertices[vk];
      }
    }
  } else {
    if (from !== undefined) el.from = [Number(from[0]), Number(from[1]), Number(from[2])];
    if (to !== undefined) el.to = [Number(to[0]), Number(to[1]), Number(to[2])];
    for (let i = 0; i < 3; i++) {
      if (el.from[i] > el.to[i]) {
        const tmp = el.from[i]; el.from[i] = el.to[i]; el.to[i] = tmp;
      }
    }
    if (inflate !== undefined) el.inflate = Number(inflate);
    if (faces && typeof faces === "object") {
      if (!el.faces) el.faces = {};
      for (const [fn, fVal] of Object.entries(faces)) {
        if (fVal === null) el.faces[fn] = { uv: [0, 0, 0, 0], texture: null };
        else el.faces[fn] = { ...(el.faces[fn] || {}), ...fVal };
      }
    }
    if (texture !== undefined && el.faces) {
      for (const f of Object.values(el.faces)) {
        if (f && f.texture !== null) f.texture = texture;
      }
    }
  }

  if (group !== undefined) {
    model.outliner = removeUuidFromOutliner(model.outliner, new Set([el.uuid]));
    if (group) {
      let grp = findOutlinerGroup(model.outliner, group);
      if (!grp) grp = addGroup(model, { name: group, origin: el.origin || [0, 0, 0] });
      grp.children.push(el.uuid);
    } else {
      model.outliner.push(el.uuid);
    }
  }

  return {
    name: el.name,
    uuid: el.uuid,
    type: el.type || "cube",
    vertexCount: el.type === "mesh" ? Object.keys(el.vertices || {}).length : 8,
    faceCount: Object.keys(el.faces || {}).length,
  };
}

export function transformElements(
  model,
  { names = [], translate = [0, 0, 0], mirrorX = false, scale = undefined, rotate = undefined, pivot = undefined, duplicate = false } = {},
) {
  const targets = model.elements.filter((el) => names.includes(el.name) || names.includes(el.uuid)), affected = [];
  const scaleVec =
    scale === undefined
      ? null
      : Array.isArray(scale)
        ? [Number(scale[0]) || 1, Number(scale[1]) || 1, Number(scale[2]) || 1]
        : [Number(scale) || 1, Number(scale) || 1, Number(scale) || 1];
  const rotDelta = Array.isArray(rotate) ? [Number(rotate[0]) || 0, Number(rotate[1]) || 0, Number(rotate[2]) || 0] : null;
  const r4 = (v) => Math.round(v * 10000) / 10000;

  for (const el of targets) {
    const item = duplicate ? JSON.parse(JSON.stringify(el)) : el;
    if (duplicate) { item.uuid = crypto.randomUUID(); item.name = `${el.name}_${mirrorX ? "mirrored" : "copy"}`; }
    if (!item.origin) item.origin = [0, 0, 0];
    if (!item.rotation) item.rotation = [0, 0, 0];
    const pvt = Array.isArray(pivot) ? pivot : item.origin;

    if (item.type !== "mesh") {
      if (mirrorX) {
        const f0 = -item.to[0], t0 = -item.from[0];
        item.from[0] = f0; item.to[0] = t0;
        item.origin[0] = -item.origin[0];
        item.rotation[1] = -item.rotation[1];
        item.rotation[2] = -item.rotation[2];
      }
      if (scaleVec) {
        for (let i = 0; i < 3; i++) {
          item.from[i] = r4(pvt[i] + (item.from[i] - pvt[i]) * scaleVec[i]);
          item.to[i] = r4(pvt[i] + (item.to[i] - pvt[i]) * scaleVec[i]);
          item.origin[i] = r4(pvt[i] + (item.origin[i] - pvt[i]) * scaleVec[i]);
          if (item.from[i] > item.to[i]) { const tmp = item.from[i]; item.from[i] = item.to[i]; item.to[i] = tmp; }
        }
      }
      if (rotDelta) {
        for (let i = 0; i < 3; i++) item.rotation[i] = r4((item.rotation[i] || 0) + rotDelta[i]);
      }
      for (let i = 0; i < 3; i++) {
        item.from[i] = r4(item.from[i] + (translate[i] || 0));
        item.to[i] = r4(item.to[i] + (translate[i] || 0));
        item.origin[i] = r4(item.origin[i] + (translate[i] || 0));
      }
    } else {
      if (mirrorX) {
        item.origin[0] = -item.origin[0];
        item.rotation[1] = -item.rotation[1];
        item.rotation[2] = -item.rotation[2];
        for (const vk of Object.keys(item.vertices || {})) {
          item.vertices[vk][0] = -item.vertices[vk][0];
        }
      }
      if (scaleVec) {
        const oldOrigin = item.origin.slice();
        for (let i = 0; i < 3; i++) item.origin[i] = r4(pvt[i] + (oldOrigin[i] - pvt[i]) * scaleVec[i]);
        for (const vk of Object.keys(item.vertices || {})) {
          const v = item.vertices[vk];
          item.vertices[vk] = [r4(v[0] * scaleVec[0]), r4(v[1] * scaleVec[1]), r4(v[2] * scaleVec[2])];
        }
      }
      if (rotDelta) {
        for (let i = 0; i < 3; i++) item.rotation[i] = r4((item.rotation[i] || 0) + rotDelta[i]);
      }
      for (let i = 0; i < 3; i++) item.origin[i] = r4(item.origin[i] + (translate[i] || 0));
    }
    if (duplicate) { model.elements.push(item); model.outliner.push(item.uuid); }
    affected.push({ name: item.name, uuid: item.uuid });
  }
  return affected;
}

export function inspectModel(model, { detailed = false, filter = undefined, includeVertices = false } = {}) {
  const summarize = (nodes) => (nodes || []).map((n) => typeof n === "string" ? (model.elements.find((e) => e.uuid === n) ? { type: model.elements.find((e) => e.uuid === n).type || "cube", name: model.elements.find((e) => e.uuid === n).name, uuid: n } : { uuid: n }) : { type: "group", name: n.name, uuid: n.uuid, origin: n.origin, rotation: n.rotation, children: summarize(n.children) });
  const base = {
    name: model.name, resolution: model.resolution,
    counts: { elements: model.elements.length, cubes: model.elements.filter((e) => e.type !== "mesh").length, meshes: model.elements.filter((e) => e.type === "mesh").length, textures: model.textures.length, animations: model.animations.length },
    textures: model.textures.map((t, i) => ({ index: i, name: t.name, width: t.width || model.resolution.width, height: t.height || model.resolution.height })),
    animations: model.animations.map((a) => ({ name: a.name, length: a.length, loop: a.loop, bones: Object.values(a.animators || {}).map((b) => b.name) })),
    outliner: summarize(model.outliner),
  };
  if (detailed || filter || includeVertices) {
    const { chains, groupPaths } = getParentMap(model);
    const flt = filter ? String(filter).toLowerCase() : null;
    const elementsDetailed = [];
    for (const el of model.elements) {
      const grp = groupPaths.get(el.uuid) || "";
      if (flt && !String(el.name || "").toLowerCase().includes(flt) && !grp.toLowerCase().includes(flt)) continue;
      const bbox = computeElementWorldBbox(el, chains.get(el.uuid) || []);
      const entry = {
        name: el.name,
        uuid: el.uuid,
        type: el.type || "cube",
        group: grp || null,
        origin: el.origin || [0, 0, 0],
        rotation: el.rotation || [0, 0, 0],
        visibility: el.visibility !== false,
        bbox,
        ...(el.type === "mesh"
          ? { vertexCount: Object.keys(el.vertices || {}).length, faceCount: Object.keys(el.faces || {}).length }
          : { from: el.from, to: el.to, inflate: el.inflate || 0 }),
      };
      if (includeVertices && el.type === "mesh") {
        entry.vertices = el.vertices;
        entry.faces = el.faces;
      }
      elementsDetailed.push(entry);
    }
    base.elements = elementsDetailed;
  }
  return base;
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
