// Blockbench (.bbmodel) -> Three.js Scene & Animation Loader
(function (global) {
  "use strict";
  const SCALE = 1 / 16;
  const DEG2RAD = Math.PI / 180;
  const FACE_DEFS = {
    north: { dir: [0, 0, -1], corners: (x1, y1, z1, x2, y2, z2) => [[x2, y2, z1], [x1, y2, z1], [x1, y1, z1], [x2, y1, z1]] },
    south: { dir: [0, 0, 1], corners: (x1, y1, z1, x2, y2, z2) => [[x1, y2, z2], [x2, y2, z2], [x2, y1, z2], [x1, y1, z2]] },
    east: { dir: [1, 0, 0], corners: (x1, y1, z1, x2, y2, z2) => [[x2, y2, z2], [x2, y2, z1], [x2, y1, z1], [x2, y1, z2]] },
    west: { dir: [-1, 0, 0], corners: (x1, y1, z1, x2, y2, z2) => [[x1, y2, z1], [x1, y2, z2], [x1, y1, z2], [x1, y1, z1]] },
    up: { dir: [0, 1, 0], corners: (x1, y1, z1, x2, y2, z2) => [[x1, y2, z1], [x2, y2, z1], [x2, y2, z2], [x1, y2, z2]] },
    down: { dir: [0, -1, 0], corners: (x1, y1, z1, x2, y2, z2) => [[x1, y1, z2], [x2, y1, z2], [x2, y1, z1], [x1, y1, z1]] },
  };
  function loadImageFromSource(source) {
    return new Promise((resolve) => {
      if (!source || typeof source !== "string") { resolve(null); return; }
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = source;
    });
  }
  function createFallbackMaterial(THREE, colorHex) {
    return new THREE.MeshStandardMaterial({ color: colorHex != null ? colorHex : 0x9aa4b2, roughness: 0.72, metalness: 0.05, side: THREE.DoubleSide });
  }
  function createPixelArtMaterial(THREE, img) {
    const tex = new THREE.Texture(img);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.flipY = false;
    if ("colorSpace" in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78, metalness: 0.04, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide });
  }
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
  function buildCubeObject(THREE, el, materials, texturesList, defaultRes, fallbackMat) {
    const inflate = Number(el.inflate || 0);
    const from = el.from || [0, 0, 0];
    const to = el.to || [1, 1, 1];
    const origin = el.origin || [0, 0, 0];
    const rot = el.rotation || [0, 0, 0];
    const x1 = (from[0] - inflate - origin[0]) * SCALE;
    const y1 = (from[1] - inflate - origin[1]) * SCALE;
    const z1 = (from[2] - inflate - origin[2]) * SCALE;
    const x2 = (to[0] + inflate - origin[0]) * SCALE;
    const y2 = (to[1] + inflate - origin[1]) * SCALE;
    const z2 = (to[2] + inflate - origin[2]) * SCALE;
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
    const holder = new THREE.Group();
    holder.name = el.name || el.uuid || "cube";
    holder.position.set(origin[0] * SCALE, origin[1] * SCALE, origin[2] * SCALE);
    holder.rotation.order = "ZYX";
    holder.rotation.set(rot[0] * DEG2RAD, rot[1] * DEG2RAD, rot[2] * DEG2RAD);
    holder.visible = el.visibility !== false;
    for (const [matKey, b] of buckets.entries()) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(b.positions, 3));
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(b.normals, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(b.uvs, 2));
      const mesh = new THREE.Mesh(geo, matKey >= 0 && materials[matKey] ? materials[matKey] : fallbackMat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      holder.add(mesh);
    }
    return { object: holder, triCount };
  }
  function buildMeshObject(THREE, el, materials, texturesList, defaultRes, fallbackMat) {
    const origin = el.origin || [0, 0, 0];
    const rot = el.rotation || [0, 0, 0];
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
      if (!buckets.has(matKey)) buckets.set(matKey, { positions: [], uvs: [] });
      const b = buckets.get(matKey);
      const vIds = f.vertices, faceUv = f.uv || {};
      for (let i = 1; i < vIds.length - 1; i++) {
        for (const vid of [vIds[0], vIds[i], vIds[i + 1]]) {
          const vp = verts[vid] || [0, 0, 0];
          b.positions.push(vp[0] * SCALE, vp[1] * SCALE, vp[2] * SCALE);
          const uvp = faceUv[vid] || [0, 0];
          b.uvs.push((uvp[0] || 0) / uvW, (uvp[1] || 0) / uvH);
        }
        triCount += 1;
      }
    }
    const holder = new THREE.Group();
    holder.name = el.name || el.uuid || "mesh";
    holder.position.set(origin[0] * SCALE, origin[1] * SCALE, origin[2] * SCALE);
    holder.rotation.order = "ZYX";
    holder.rotation.set(rot[0] * DEG2RAD, rot[1] * DEG2RAD, rot[2] * DEG2RAD);
    holder.visible = el.visibility !== false;
    for (const [matKey, b] of buckets.entries()) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(b.positions, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(b.uvs, 2));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, matKey >= 0 && materials[matKey] ? materials[matKey] : fallbackMat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      holder.add(mesh);
    }
    return { object: holder, triCount };
  }
  function interpolateChannel(keyframes, time) {
    if (!keyframes || keyframes.length === 0) return null;
    const evalM = global.BBMolang ? global.BBMolang.eval : (v) => Number(v) || 0;
    const getVec = (kf, t) => {
      const dp = Array.isArray(kf.data_points) && kf.data_points.length > 0 ? kf.data_points[0] : { x: 0, y: 0, z: 0 };
      return [evalM(dp.x, t), evalM(dp.y, t), evalM(dp.z, t)];
    };
    if (keyframes.length === 1 || time <= keyframes[0].time) return getVec(keyframes[0], time);
    const last = keyframes[keyframes.length - 1];
    if (time >= last.time) return getVec(last, time);
    let idx = 0;
    for (let i = 0; i < keyframes.length - 1; i++) {
      if (time >= keyframes[i].time && time <= keyframes[i + 1].time) { idx = i; break; }
    }
    const k1 = keyframes[idx], k2 = keyframes[idx + 1];
    const span = k2.time - k1.time;
    const alpha = span > 1e-6 ? (time - k1.time) / span : 0;
    if (k1.interpolation === "step") return getVec(k1, time);
    const v1 = getVec(k1, time), v2 = getVec(k2, time);
    if (k1.interpolation === "catmullrom" && keyframes.length >= 3) {
      const v0 = getVec(keyframes[Math.max(0, idx - 1)], time);
      const v3 = getVec(keyframes[Math.min(keyframes.length - 1, idx + 2)], time);
      const t = alpha, t2 = t * t, t3 = t2 * t, out = [0, 0, 0];
      for (let c = 0; c < 3; c++) {
        out[c] = 0.5 * (2 * v1[c] + (-v0[c] + v2[c]) * t + (2 * v0[c] - 5 * v1[c] + 4 * v2[c] - v3[c]) * t2 + (-v0[c] + 3 * v1[c] - 3 * v2[c] + v3[c]) * t3);
      }
      return out;
    }
    return [v1[0] + (v2[0] - v1[0]) * alpha, v1[1] + (v2[1] - v1[1]) * alpha, v1[2] + (v2[2] - v1[2]) * alpha];
  }
  function parseAnimations(rawAnimations) {
    if (!Array.isArray(rawAnimations)) return [];
    return rawAnimations.map((anim, index) => {
      const animators = [], rawAnimators = anim.animators || {};
      let maxTime = Number(anim.length || 0);
      for (const boneKey of Object.keys(rawAnimators)) {
        const boneAnim = rawAnimators[boneKey];
        if (!boneAnim || !Array.isArray(boneAnim.keyframes)) continue;
        const channels = { position: [], rotation: [], scale: [] };
        for (const kf of boneAnim.keyframes) {
          const ch = kf.channel;
          if (!channels[ch]) continue;
          const t = Number(kf.time || 0);
          if (t > maxTime) maxTime = t;
          channels[ch].push({ time: t, interpolation: kf.interpolation || "linear", data_points: kf.data_points || [{ x: 0, y: 0, z: 0 }] });
        }
        channels.position.sort((a, b) => a.time - b.time);
        channels.rotation.sort((a, b) => a.time - b.time);
        channels.scale.sort((a, b) => a.time - b.time);
        animators.push({ uuid: boneKey, name: boneAnim.name || boneKey, channels });
      }
      return { name: anim.name || `Animation #${index + 1}`, duration: maxTime > 0 ? maxTime : 1.0, loop: anim.loop !== "once", animators };
    });
  }
  async function loadBBModel(THREE, data) {
    const defaultRes = { width: (data.resolution && data.resolution.width) || 16, height: (data.resolution && data.resolution.height) || 16 };
    const texturesList = Array.isArray(data.textures) ? data.textures : [];
    const fallbackMat = createFallbackMaterial(THREE, 0x8b95a5);
    const materials = await Promise.all(texturesList.map(async (texObj) => {
      const img = await loadImageFromSource(texObj.source);
      return img ? createPixelArtMaterial(THREE, img) : createFallbackMaterial(THREE, 0x9aa4b2);
    }));
    const elementMap = new Map();
    let totalTriangles = 0, cubeCount = 0, meshCount = 0;
    for (const el of Array.isArray(data.elements) ? data.elements : []) {
      const id = el.uuid || el.name;
      if (el.type === "mesh") {
        const built = buildMeshObject(THREE, el, materials, texturesList, defaultRes, fallbackMat);
        elementMap.set(id, { el, obj: built.object });
        totalTriangles += built.triCount; meshCount++;
      } else {
        const built = buildCubeObject(THREE, el, materials, texturesList, defaultRes, fallbackMat);
        elementMap.set(id, { el, obj: built.object });
        totalTriangles += built.triCount; cubeCount++;
      }
    }
    const groupMetaMap = new Map();
    if (Array.isArray(data.groups)) {
      for (const g of data.groups) if (g && g.uuid) groupMetaMap.set(g.uuid, g);
    }
    const root = new THREE.Group();
    root.name = data.name || "bbmodel_root";
    const bonesByUuid = new Map(), bonesByName = new Map(), restPose = new Map(), placedElements = new Set();
    function buildOutlinerNode(node, parentObj, parentOrigin) {
      if (typeof node === "string") {
        const entry = elementMap.get(node);
        if (entry && !placedElements.has(node)) {
          placedElements.add(node);
          entry.obj.position.x -= parentOrigin[0] * SCALE;
          entry.obj.position.y -= parentOrigin[1] * SCALE;
          entry.obj.position.z -= parentOrigin[2] * SCALE;
          parentObj.add(entry.obj);
        }
        return;
      }
      if (!node || typeof node !== "object") return;
      const meta = (node.uuid && groupMetaMap.get(node.uuid)) || node;
      const origin = meta.origin || [0, 0, 0], rot = meta.rotation || [0, 0, 0];
      const groupObj = new THREE.Group();
      groupObj.name = meta.name || meta.uuid || "group";
      groupObj.position.set((origin[0] - parentOrigin[0]) * SCALE, (origin[1] - parentOrigin[1]) * SCALE, (origin[2] - parentOrigin[2]) * SCALE);
      groupObj.rotation.order = "ZYX";
      groupObj.rotation.set(rot[0] * DEG2RAD, rot[1] * DEG2RAD, rot[2] * DEG2RAD);
      groupObj.visible = meta.visibility !== false;
      parentObj.add(groupObj);
      if (meta.uuid) bonesByUuid.set(meta.uuid, groupObj);
      if (meta.name) bonesByName.set(meta.name, groupObj);
      restPose.set(groupObj, { pos: groupObj.position.clone(), rot: groupObj.rotation.clone(), scale: groupObj.scale.clone() });
      for (const child of Array.isArray(node.children) ? node.children : []) buildOutlinerNode(child, groupObj, origin);
    }
    if (Array.isArray(data.outliner) && data.outliner.length > 0) {
      for (const item of data.outliner) buildOutlinerNode(item, root, [0, 0, 0]);
    }
    for (const [id, entry] of elementMap.entries()) {
      if (!placedElements.has(id)) { placedElements.add(id); root.add(entry.obj); }
    }
    const animations = parseAnimations(data.animations);
    function resetPose() {
      for (const [obj, rest] of restPose.entries()) { obj.position.copy(rest.pos); obj.rotation.copy(rest.rot); obj.scale.copy(rest.scale); }
    }
    function applyAnimationFrame(clip, time) {
      resetPose();
      if (!clip || !clip.animators) return;
      for (const animator of clip.animators) {
        const bone = bonesByUuid.get(animator.uuid) || bonesByName.get(animator.name);
        if (!bone) continue;
        const rest = restPose.get(bone);
        if (!rest) continue;
        const posVal = interpolateChannel(animator.channels.position, time);
        if (posVal) bone.position.set(rest.pos.x + posVal[0] * SCALE, rest.pos.y + posVal[1] * SCALE, rest.pos.z + posVal[2] * SCALE);
        const rotVal = interpolateChannel(animator.channels.rotation, time);
        if (rotVal) bone.rotation.set(rest.rot.x + rotVal[0] * DEG2RAD, rest.rot.y + rotVal[1] * DEG2RAD, rest.rot.z + rotVal[2] * DEG2RAD);
        const scaleVal = interpolateChannel(animator.channels.scale, time);
        if (scaleVal) bone.scale.set(rest.scale.x * (scaleVal[0] || 1), rest.scale.y * (scaleVal[1] || 1), rest.scale.z * (scaleVal[2] || 1));
      }
    }
    return { scene: root, animations, applyAnimationFrame, resetPose, stats: { triangleCount: totalTriangles, cubeCount, meshCount, textureCount: texturesList.length, animationCount: animations.length } };
  }
  global.BBModelLoader = { load: loadBBModel };
})(window);
