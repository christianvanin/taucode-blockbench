// Lossless Blockbench (.bbmodel) -> glTF 2.0 / GLB / OBJ+MTL+PNG / Binary STL Exporter
// Preserves pixel-art PNG textures (zero re-encoding loss), alpha modes, NearestFilter,
// bone hierarchy/pivots, and all animations (including Molang, Catmull-Rom, Step, ZYX Euler -> Quaternion continuity).
(function (global) {
  "use strict";

  const DEG2RAD = Math.PI / 180;
  const BASE_SCALE = 1 / 16;

  const FACE_DEFS = {
    north: { dir: [0, 0, -1], corners: (x1, y1, z1, x2, y2, z2) => [[x2, y2, z1], [x1, y2, z1], [x1, y1, z1], [x2, y1, z1]] },
    south: { dir: [0, 0, 1], corners: (x1, y1, z1, x2, y2, z2) => [[x1, y2, z2], [x2, y2, z2], [x2, y1, z2], [x1, y1, z2]] },
    east: { dir: [1, 0, 0], corners: (x1, y1, z1, x2, y2, z2) => [[x2, y2, z2], [x2, y2, z1], [x2, y1, z1], [x2, y1, z2]] },
    west: { dir: [-1, 0, 0], corners: (x1, y1, z1, x2, y2, z2) => [[x1, y2, z1], [x1, y2, z2], [x1, y1, z2], [x1, y1, z1]] },
    up: { dir: [0, 1, 0], corners: (x1, y1, z1, x2, y2, z2) => [[x1, y2, z1], [x2, y2, z1], [x2, y2, z2], [x1, y2, z2]] },
    down: { dir: [0, -1, 0], corners: (x1, y1, z1, x2, y2, z2) => [[x1, y1, z2], [x2, y1, z2], [x2, y1, z1], [x1, y1, z1]] },
  };

  // --- Math Helpers (ZYX Euler -> Unit Quaternion, Mat4, Vec3) ---

  function eulerZYXToQuat(rx, ry, rz) {
    const cx = Math.cos(rx * 0.5), sx = Math.sin(rx * 0.5);
    const cy = Math.cos(ry * 0.5), sy = Math.sin(ry * 0.5);
    const cz = Math.cos(rz * 0.5), sz = Math.sin(rz * 0.5);
    // Three.js Euler order "ZYX": q = qz * qy * qx
    const x = sx * cy * cz - cx * sy * sz;
    const y = cx * sy * cz + sx * cy * sz;
    const z = cx * cy * sz - sx * sy * cz;
    const w = cx * cy * cz + sx * sy * sz;
    const len = Math.hypot(x, y, z, w) || 1;
    return [x / len, y / len, z / len, w / len];
  }

  function composeMat4(t, q, s) {
    const x = q[0], y = q[1], z = q[2], w = q[3];
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    const sx = s[0], sy = s[1], sz = s[2];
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

  function transformPoint(m, x, y, z) {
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

  // --- Base64 / Binary Helpers ---

  function base64ToUint8Array(b64) {
    const clean = b64.replace(/\s+/g, "");
    const bin = atob(clean);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  function uint8ArrayToBase64(bytes) {
    let bin = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  // --- Lossless Texture Extraction & Alpha Mode Detection ---

  function loadImageElement(src) {
    return new Promise((resolve) => {
      if (!src || typeof src !== "string") { resolve(null); return; }
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  async function extractLosslessTextures(texturesList) {
    const results = [];
    for (let i = 0; i < texturesList.length; i++) {
      const tex = texturesList[i] || {};
      const src = typeof tex.source === "string" ? tex.source.trim() : "";
      const rawName = (tex.name || `texture_${i}.png`).replace(/[^a-zA-Z0-9._-]/g, "_");
      const fileName = rawName.toLowerCase().endsWith(".png") ? rawName : `${rawName}.png`;

      let pngBytes = null;
      let alphaMode = "OPAQUE";

      // 1. Keep exact original PNG bytes when already a PNG data URI (zero re-encoding!)
      const pngMatch = src.match(/^data:image\/png;base64,(.+)$/i);
      if (pngMatch) {
        try {
          pngBytes = base64ToUint8Array(pngMatch[1]);
        } catch {
          pngBytes = null;
        }
      }

      // 2. Load image to inspect alpha channel (and fallback-encode to PNG if source was webp/jpeg/etc.)
      const img = await loadImageElement(src);
      if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0);
          const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let hasZeroAlpha = false;
          let hasPartialAlpha = false;
          for (let p = 3; p < pixels.length; p += 4) {
            const a = pixels[p];
            if (a === 0) hasZeroAlpha = true;
            else if (a < 250) { hasPartialAlpha = true; break; }
          }
          if (hasPartialAlpha) alphaMode = "BLEND";
          else if (hasZeroAlpha) alphaMode = "MASK";
          else alphaMode = "OPAQUE";

          if (!pngBytes) {
            const dataUrl = canvas.toDataURL("image/png");
            const m = dataUrl.match(/^data:image\/png;base64,(.+)$/i);
            if (m) pngBytes = base64ToUint8Array(m[1]);
          }
        }
      }

      results.push({
        index: i,
        name: tex.name || `texture_${i}`,
        fileName,
        pngBytes,
        alphaMode,
        uvWidth: tex.uv_width || tex.width || 0,
        uvHeight: tex.uv_height || tex.height || 0,
      });
    }
    return results;
  }

  // --- Geometry & Hierarchy Builder (1:1 with bbmodel-loader.js) ---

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
      const vIds = f.vertices;
      const faceUv = f.uv || {};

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

  // --- Animation Evaluation & Baking Helpers ---

  function isMolangExpression(val) {
    if (typeof val === "number") return false;
    if (val === null || val === undefined) return false;
    const raw = String(val).trim();
    if (!raw) return false;
    return !Number.isFinite(Number(raw));
  }

  function channelUsesMolangOrSpline(keyframes) {
    for (const kf of keyframes) {
      if (kf.interpolation === "catmullrom" || kf.interpolation === "bezier") return true;
      const dp = Array.isArray(kf.data_points) && kf.data_points.length > 0 ? kf.data_points[0] : null;
      if (dp && (isMolangExpression(dp.x) || isMolangExpression(dp.y) || isMolangExpression(dp.z))) {
        return true;
      }
    }
    return false;
  }

  function evalKeyframeVec(kf, time, defaultVal) {
    const evalM = global.BBMolang ? global.BBMolang.eval : (v) => Number(v) || 0;
    const dp = Array.isArray(kf.data_points) && kf.data_points.length > 0 ? kf.data_points[0] : null;
    if (!dp) return [defaultVal, defaultVal, defaultVal];
    const evalCoord = (raw) => {
      if (raw === undefined || raw === null || raw === "") return defaultVal;
      return evalM(raw, time);
    };
    return [evalCoord(dp.x), evalCoord(dp.y), evalCoord(dp.z)];
  }

  function interpolateChannel(keyframes, time, defaultVal) {
    if (!keyframes || keyframes.length === 0) return null;
    if (keyframes.length === 1 || time <= keyframes[0].time) {
      return evalKeyframeVec(keyframes[0], time, defaultVal);
    }
    const last = keyframes[keyframes.length - 1];
    if (time >= last.time) {
      return evalKeyframeVec(last, time, defaultVal);
    }
    let idx = 0;
    for (let i = 0; i < keyframes.length - 1; i++) {
      if (time >= keyframes[i].time && time <= keyframes[i + 1].time) { idx = i; break; }
    }
    const k1 = keyframes[idx], k2 = keyframes[idx + 1];
    const span = k2.time - k1.time;
    const alpha = span > 1e-6 ? (time - k1.time) / span : 0;
    if (k1.interpolation === "step") return evalKeyframeVec(k1, time, defaultVal);
    const v1 = evalKeyframeVec(k1, time, defaultVal);
    const v2 = evalKeyframeVec(k2, time, defaultVal);
    if (k1.interpolation === "catmullrom" && keyframes.length >= 3) {
      const v0 = evalKeyframeVec(keyframes[Math.max(0, idx - 1)], time, defaultVal);
      const v3 = evalKeyframeVec(keyframes[Math.min(keyframes.length - 1, idx + 2)], time, defaultVal);
      const t = alpha, t2 = t * t, t3 = t2 * t, out = [0, 0, 0];
      for (let c = 0; c < 3; c++) {
        out[c] = 0.5 * (
          2 * v1[c] +
          (-v0[c] + v2[c]) * t +
          (2 * v0[c] - 5 * v1[c] + 4 * v2[c] - v3[c]) * t2 +
          (-v0[c] + 3 * v1[c] - 3 * v2[c] + v3[c]) * t3
        );
      }
      return out;
    }
    return [
      v1[0] + (v2[0] - v1[0]) * alpha,
      v1[1] + (v2[1] - v1[1]) * alpha,
      v1[2] + (v2[2] - v1[2]) * alpha,
    ];
  }

  function buildSampleTimestamps(keyframes, duration, fps, forceBake) {
    const set = new Set();
    for (const kf of keyframes) {
      const t = Math.max(0, Number(kf.time || 0));
      set.add(Math.round(t * 10000) / 10000);
    }
    if (forceBake && duration > 0) {
      const step = 1 / fps;
      const count = Math.ceil(duration * fps);
      for (let i = 0; i <= count; i++) {
        const t = Math.min(duration, i * step);
        set.add(Math.round(t * 10000) / 10000);
      }
    }
    const times = Array.from(set).sort((a, b) => a - b);
    if (times.length === 0) times.push(0);
    return times;
  }

  function rotationNeedsSubdivision(keyframes) {
    for (let i = 0; i < keyframes.length - 1; i++) {
      if (keyframes[i].interpolation === "step") continue;
      const v1 = evalKeyframeVec(keyframes[i], keyframes[i].time, 0);
      const v2 = evalKeyframeVec(keyframes[i + 1], keyframes[i + 1].time, 0);
      const maxDelta = Math.max(Math.abs(v2[0] - v1[0]), Math.abs(v2[1] - v1[1]), Math.abs(v2[2] - v1[2]));
      if (maxDelta > 45) return true;
    }
    return false;
  }

  // --- Scene Graph Builder (shared across GLB, glTF, OBJ, STL) ---

  function buildSceneGraph(data, scale) {
    const defaultRes = {
      width: (data.resolution && data.resolution.width) || 16,
      height: (data.resolution && data.resolution.height) || 16,
    };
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
    function uniqueNodeName(raw, fallback) {
      const base = String(raw || fallback || "node").replace(/[./\\:\s]+/g, "_");
      const count = usedNames.get(base) || 0;
      usedNames.set(base, count + 1);
      return count === 0 ? base : `${base}_${count}`;
    }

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
      const origin = entry.origin;
      const rot = entry.rotation;
      const rx = rot[0] * DEG2RAD, ry = rot[1] * DEG2RAD, rz = rot[2] * DEG2RAD;
      const node = {
        index: nodes.length,
        name: uniqueNodeName(entry.el.name || entry.el.uuid, "element"),
        translation: [
          (origin[0] - parentOrigin[0]) * scale,
          (origin[1] - parentOrigin[1]) * scale,
          (origin[2] - parentOrigin[2]) * scale,
        ],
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
      if (typeof item === "string") {
        addElementNode(item, parentNode, parentOrigin);
        return;
      }
      if (!item || typeof item !== "object") return;
      const meta = (item.uuid && groupMetaMap.get(item.uuid)) || item;
      if (meta.visibility === false) return;
      const origin = meta.origin || [0, 0, 0];
      const rot = meta.rotation || [0, 0, 0];
      const rx = rot[0] * DEG2RAD, ry = rot[1] * DEG2RAD, rz = rot[2] * DEG2RAD;
      const node = {
        index: nodes.length,
        name: uniqueNodeName(meta.name || meta.uuid, "group"),
        translation: [
          (origin[0] - parentOrigin[0]) * scale,
          (origin[1] - parentOrigin[1]) * scale,
          (origin[2] - parentOrigin[2]) * scale,
        ],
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

      for (const child of Array.isArray(item.children) ? item.children : []) {
        walkOutliner(child, node, origin);
      }
    }

    if (Array.isArray(data.outliner) && data.outliner.length > 0) {
      for (const item of data.outliner) walkOutliner(item, rootNode, [0, 0, 0]);
    }
    for (const elId of elementMap.keys()) {
      if (!placedElements.has(elId)) addElementNode(elId, rootNode, [0, 0, 0]);
    }

    return { nodes, bonesByUuid, bonesByName, totalTriangles, texturesList };
  }

  // --- glTF 2.0 Core Builder (used for both .glb and .gltf) ---

  async function buildGltfDocument(data, options) {
    const scaleMultiplier = Number(options && options.scale ? options.scale : 1.0);
    const scale = BASE_SCALE * scaleMultiplier;
    const includeTextures = options?.includeTextures !== false;
    const includeAnimations = options?.includeAnimations !== false;
    const animationIndex = typeof options?.animationIndex === "number" ? options.animationIndex : -1;
    const animationName = typeof options?.animationName === "string" && options.animationName.trim() ? options.animationName.trim() : null;
    const fps = Number(options && options.fps ? options.fps : 60);
    const binaryMode = Boolean(options && options.binary);

    const graph = buildSceneGraph(data, scale);
    const extractedTextures = includeTextures ? await extractLosslessTextures(graph.texturesList) : [];

    const binChunks = [];
    let binByteLength = 0;

    function appendToBuffer(uint8View) {
      // 4-byte alignment required by glTF 2.0 spec
      const pad = (4 - (binByteLength % 4)) % 4;
      if (pad > 0) {
        binChunks.push(new Uint8Array(pad));
        binByteLength += pad;
      }
      const byteOffset = binByteLength;
      binChunks.push(uint8View);
      binByteLength += uint8View.byteLength;
      return { byteOffset, byteLength: uint8View.byteLength };
    }

    const bufferViews = [];
    const accessors = [];

    function addBufferView(uint8View, target) {
      const { byteOffset, byteLength } = appendToBuffer(uint8View);
      const bv = { buffer: 0, byteOffset, byteLength };
      if (target) bv.target = target;
      const idx = bufferViews.length;
      bufferViews.push(bv);
      return idx;
    }

    function addFloatAccessor(floatArray, type, componentCount, target, includeMinMax) {
      const f32 = new Float32Array(floatArray);
      const bvIdx = addBufferView(new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength), target);
      const count = f32.length / componentCount;
      const acc = {
        bufferView: bvIdx,
        componentType: 5126, // FLOAT
        count,
        type,
      };
      if (includeMinMax && count > 0) {
        const min = new Array(componentCount).fill(Infinity);
        const max = new Array(componentCount).fill(-Infinity);
        for (let i = 0; i < f32.length; i += componentCount) {
          for (let c = 0; c < componentCount; c++) {
            const v = f32[i + c];
            if (v < min[c]) min[c] = v;
            if (v > max[c]) max[c] = v;
          }
        }
        acc.min = min;
        acc.max = max;
      }
      const idx = accessors.length;
      accessors.push(acc);
      return idx;
    }

    // 1. Samplers, Images, Textures, Materials
    const samplers = [
      {
        magFilter: 9728, // NEAREST (crisp pixel-art)
        minFilter: 9728, // NEAREST
        wrapS: 33071,    // CLAMP_TO_EDGE
        wrapT: 33071,    // CLAMP_TO_EDGE
      },
    ];
    const images = [];
    const textures = [];
    const materials = [];
    const texIndexToMaterialIndex = new Map();

    for (const tex of extractedTextures) {
      if (!tex.pngBytes) continue;
      let imgObj;
      if (binaryMode) {
        const bvIdx = addBufferView(tex.pngBytes, 0);
        imgObj = { bufferView: bvIdx, mimeType: "image/png", name: tex.name };
      } else {
        imgObj = {
          uri: `data:image/png;base64,${uint8ArrayToBase64(tex.pngBytes)}`,
          mimeType: "image/png",
          name: tex.name,
        };
      }
      const imgIdx = images.length;
      images.push(imgObj);

      const texIdx = textures.length;
      textures.push({ sampler: 0, source: imgIdx, name: tex.name });

      const matObj = {
        name: tex.name,
        doubleSided: true,
        pbrMetallicRoughness: {
          baseColorTexture: { index: texIdx },
          metallicFactor: 0.04,
          roughnessFactor: 0.78,
        },
      };
      if (tex.alphaMode === "MASK") {
        matObj.alphaMode = "MASK";
        matObj.alphaCutoff = 0.05;
      } else if (tex.alphaMode === "BLEND") {
        matObj.alphaMode = "BLEND";
      } else {
        matObj.alphaMode = "OPAQUE";
      }

      const matIdx = materials.length;
      materials.push(matObj);
      texIndexToMaterialIndex.set(tex.index, matIdx);
    }

    let fallbackMatIdx = -1;
    function getFallbackMaterialIndex() {
      if (fallbackMatIdx < 0) {
        fallbackMatIdx = materials.length;
        materials.push({
          name: "default_material",
          doubleSided: true,
          pbrMetallicRoughness: {
            baseColorFactor: [0.6, 0.64, 0.7, 1.0],
            metallicFactor: 0.05,
            roughnessFactor: 0.72,
          },
        });
      }
      return fallbackMatIdx;
    }

    // 2. Meshes & Nodes
    const meshes = [];
    const gltfNodes = [];

    for (const node of graph.nodes) {
      const gNode = { name: node.name };
      if (node.translation[0] !== 0 || node.translation[1] !== 0 || node.translation[2] !== 0) {
        gNode.translation = node.translation;
      }
      if (
        Math.abs(node.rotation[0]) > 1e-7 ||
        Math.abs(node.rotation[1]) > 1e-7 ||
        Math.abs(node.rotation[2]) > 1e-7 ||
        Math.abs(node.rotation[3] - 1) > 1e-7
      ) {
        gNode.rotation = node.rotation;
      }
      if (node.scale[0] !== 1 || node.scale[1] !== 1 || node.scale[2] !== 1) {
        gNode.scale = node.scale;
      }
      if (node.children.length > 0) {
        gNode.children = node.children;
      }

      if (node.buckets && node.buckets.size > 0) {
        const primitives = [];
        for (const [matKey, b] of node.buckets.entries()) {
          if (b.positions.length === 0) continue;
          const posAcc = addFloatAccessor(b.positions, "VEC3", 3, 34962, true);
          const normAcc = addFloatAccessor(b.normals, "VEC3", 3, 34962, false);
          const uvAcc = addFloatAccessor(b.uvs, "VEC2", 2, 34962, false);
          const matIdx = matKey >= 0 && texIndexToMaterialIndex.has(matKey)
            ? texIndexToMaterialIndex.get(matKey)
            : getFallbackMaterialIndex();
          primitives.push({
            attributes: {
              POSITION: posAcc,
              NORMAL: normAcc,
              TEXCOORD_0: uvAcc,
            },
            material: matIdx,
            mode: 4, // TRIANGLES
          });
        }
        if (primitives.length > 0) {
          const meshIdx = meshes.length;
          meshes.push({ name: node.name, primitives });
          gNode.mesh = meshIdx;
        }
      }

      gltfNodes.push(gNode);
    }

    // 3. Animations (Lossless with Molang/Catmull-Rom baking & Quaternion Hemisphere Continuity)
    const gltfAnimations = [];
    let rawAnims = includeAnimations && Array.isArray(data.animations) ? data.animations : [];
    if (animationIndex >= 0 && animationIndex < rawAnims.length) {
      rawAnims = [rawAnims[animationIndex]];
    } else if (animationName) {
      rawAnims = rawAnims.filter((a) => a && String(a.name || "").toLowerCase() === animationName.toLowerCase());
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
          channels[kf.channel].push({
            time: t,
            interpolation: kf.interpolation || "linear",
            data_points: kf.data_points || [{ x: 0, y: 0, z: 0 }],
          });
        }
        channels.position.sort((a, b) => a.time - b.time);
        channels.rotation.sort((a, b) => a.time - b.time);
        channels.scale.sort((a, b) => a.time - b.time);
        parsedBones.push({ node: targetNode, channels });
      }

      const animChannels = [];
      const animSamplers = [];

      for (const { node, channels } of parsedBones) {
        // Position -> translation
        if (channels.position.length > 0) {
          const kfs = channels.position;
          const allStep = kfs.every((k) => k.interpolation === "step") && !channelUsesMolangOrSpline(kfs);
          const needBake = !allStep && channelUsesMolangOrSpline(kfs);
          const times = buildSampleTimestamps(kfs, duration, fps, needBake);
          const values = [];
          for (const t of times) {
            const v = interpolateChannel(kfs, t, 0) || [0, 0, 0];
            values.push(
              node.translation[0] + v[0] * scale,
              node.translation[1] + v[1] * scale,
              node.translation[2] + v[2] * scale,
            );
          }
          const inAcc = addFloatAccessor(times, "SCALAR", 1, 0, true);
          const outAcc = addFloatAccessor(values, "VEC3", 3, 0, false);
          const samplerIdx = animSamplers.length;
          animSamplers.push({
            input: inAcc,
            output: outAcc,
            interpolation: allStep ? "STEP" : "LINEAR",
          });
          animChannels.push({
            sampler: samplerIdx,
            target: { node: node.index, path: "translation" },
          });
        }

        // Rotation -> unit quaternion with hemisphere continuity
        if (channels.rotation.length > 0) {
          const kfs = channels.rotation;
          const allStep = kfs.every((k) => k.interpolation === "step") && !channelUsesMolangOrSpline(kfs);
          const needBake = !allStep && (channelUsesMolangOrSpline(kfs) || rotationNeedsSubdivision(kfs));
          const times = buildSampleTimestamps(kfs, duration, fps, needBake);
          const values = [];
          let prevQ = null;
          for (const t of times) {
            const v = interpolateChannel(kfs, t, 0) || [0, 0, 0];
            let q = eulerZYXToQuat(
              node.rotationEuler[0] + v[0] * DEG2RAD,
              node.rotationEuler[1] + v[1] * DEG2RAD,
              node.rotationEuler[2] + v[2] * DEG2RAD,
            );
            // Enforce shortest-arc quaternion continuity to prevent 360° flips
            if (prevQ) {
              const dot = prevQ[0] * q[0] + prevQ[1] * q[1] + prevQ[2] * q[2] + prevQ[3] * q[3];
              if (dot < 0) q = [-q[0], -q[1], -q[2], -q[3]];
            }
            prevQ = q;
            values.push(q[0], q[1], q[2], q[3]);
          }
          const inAcc = addFloatAccessor(times, "SCALAR", 1, 0, true);
          const outAcc = addFloatAccessor(values, "VEC4", 4, 0, false);
          const samplerIdx = animSamplers.length;
          animSamplers.push({
            input: inAcc,
            output: outAcc,
            interpolation: allStep ? "STEP" : "LINEAR",
          });
          animChannels.push({
            sampler: samplerIdx,
            target: { node: node.index, path: "rotation" },
          });
        }

        // Scale -> scale
        if (channels.scale.length > 0) {
          const kfs = channels.scale;
          const allStep = kfs.every((k) => k.interpolation === "step") && !channelUsesMolangOrSpline(kfs);
          const needBake = !allStep && channelUsesMolangOrSpline(kfs);
          const times = buildSampleTimestamps(kfs, duration, fps, needBake);
          const values = [];
          for (const t of times) {
            const v = interpolateChannel(kfs, t, 1) || [1, 1, 1];
            values.push(
              node.scale[0] * v[0],
              node.scale[1] * v[1],
              node.scale[2] * v[2],
            );
          }
          const inAcc = addFloatAccessor(times, "SCALAR", 1, 0, true);
          const outAcc = addFloatAccessor(values, "VEC3", 3, 0, false);
          const samplerIdx = animSamplers.length;
          animSamplers.push({
            input: inAcc,
            output: outAcc,
            interpolation: allStep ? "STEP" : "LINEAR",
          });
          animChannels.push({
            sampler: samplerIdx,
            target: { node: node.index, path: "scale" },
          });
        }
      }

      if (animChannels.length > 0) {
        gltfAnimations.push({
          name: anim.name || `Animation_${aIdx + 1}`,
          channels: animChannels,
          samplers: animSamplers,
        });
      }
    }

    // Pad final binary buffer to 4-byte boundary
    const finalPad = (4 - (binByteLength % 4)) % 4;
    if (finalPad > 0) {
      binChunks.push(new Uint8Array(finalPad));
      binByteLength += finalPad;
    }

    const binBuffer = new Uint8Array(binByteLength);
    let offset = 0;
    for (const c of binChunks) {
      binBuffer.set(c, offset);
      offset += c.byteLength;
    }

    const gltf = {
      asset: {
        version: "2.0",
        generator: "TauCode Blockbench 3D Studio Converter",
      },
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
          : {
              byteLength: binBuffer.byteLength,
              uri: `data:application/octet-stream;base64,${uint8ArrayToBase64(binBuffer)}`,
            },
      ],
    };

    if (images.length > 0) {
      gltf.samplers = samplers;
      gltf.images = images;
      gltf.textures = textures;
    }
    if (gltfAnimations.length > 0) {
      gltf.animations = gltfAnimations;
    }

    // Post-export integrity validation
    if (meshes.length === 0) {
      throw new Error("Export aborted: no visible 3D geometry found in model.");
    }
    if (extractedTextures.filter((t) => t.pngBytes).length !== images.length) {
      throw new Error("Export integrity check failed: texture count mismatch.");
    }

    return {
      gltf,
      binBuffer,
      stats: {
        triangles: graph.totalTriangles,
        meshes: meshes.length,
        textures: images.length,
        animations: gltfAnimations.length,
      },
    };
  }

  async function exportGLB(data, options) {
    const { gltf, binBuffer, stats } = await buildGltfDocument(data, { ...options, binary: true });
    const encoder = new TextEncoder();
    const rawJsonBytes = encoder.encode(JSON.stringify(gltf));
    const jsonPad = (4 - (rawJsonBytes.byteLength % 4)) % 4;
    const jsonChunkLen = rawJsonBytes.byteLength + jsonPad;
    const binChunkLen = binBuffer.byteLength;

    const totalLen = 12 + 8 + jsonChunkLen + (binChunkLen > 0 ? 8 + binChunkLen : 0);
    const glb = new Uint8Array(totalLen);
    const dv = new DataView(glb.buffer);

    // 12-byte GLB header
    dv.setUint32(0, 0x46546c67, true); // "glTF"
    dv.setUint32(4, 2, true);          // version 2
    dv.setUint32(8, totalLen, true);

    // JSON chunk
    dv.setUint32(12, jsonChunkLen, true);
    dv.setUint32(16, 0x4e4f534a, true); // "JSON"
    glb.set(rawJsonBytes, 20);
    for (let i = 0; i < jsonPad; i++) glb[20 + rawJsonBytes.byteLength + i] = 0x20; // space padding

    // BIN chunk
    if (binChunkLen > 0) {
      const binStart = 20 + jsonChunkLen;
      dv.setUint32(binStart, binChunkLen, true);
      dv.setUint32(binStart + 4, 0x004e4942, true); // "BIN\0"
      glb.set(binBuffer, binStart + 8);
    }

    return { bytes: glb, stats };
  }

  async function exportGLTF(data, options) {
    const { gltf, stats } = await buildGltfDocument(data, { ...options, binary: false });
    return { json: JSON.stringify(gltf, null, 2), stats };
  }

  // --- World-Space Flattener (for static OBJ & STL) ---

  function computeWorldMatrices(nodes) {
    const mats = new Array(nodes.length);
    const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    function visit(idx, parentMat) {
      const n = nodes[idx];
      const local = composeMat4(n.translation, n.rotation, n.scale);
      const world = mulMat4(parentMat, local);
      mats[idx] = world;
      for (const c of n.children) visit(c, world);
    }
    if (nodes.length > 0) visit(0, identity);
    return mats;
  }

  async function exportOBJ(data, options) {
    const scaleMultiplier = Number(options && options.scale ? options.scale : 1.0);
    const scale = BASE_SCALE * scaleMultiplier;
    const mtlFileName = (options && options.mtlFileName) || "model.mtl";
    const texPrefix = (options && options.texPrefix) || "model";

    const graph = buildSceneGraph(data, scale);
    const extractedTextures = await extractLosslessTextures(graph.texturesList);
    const worldMats = computeWorldMatrices(graph.nodes);

    const objLines = [
      "# Exported by TauCode Blockbench 3D Studio Converter",
      `mtllib ${mtlFileName}`,
    ];
    const mtlLines = ["# Materials exported by TauCode Blockbench 3D Studio Converter"];
    const outTextures = [];
    const usedMatKeys = new Set();

    let vOffset = 1;
    let vtOffset = 1;
    let vnOffset = 1;

    for (const node of graph.nodes) {
      if (!node.buckets || node.buckets.size === 0) continue;
      const m = worldMats[node.index];
      objLines.push(`o ${node.name}`);

      for (const [matKey, b] of node.buckets.entries()) {
        if (b.positions.length === 0) continue;
        usedMatKeys.add(matKey);
        const matName = matKey >= 0 ? `mat_${matKey}` : "mat_default";
        objLines.push(`usemtl ${matName}`);

        const vertCount = b.positions.length / 3;
        for (let i = 0; i < vertCount; i++) {
          const p = transformPoint(m, b.positions[i * 3], b.positions[i * 3 + 1], b.positions[i * 3 + 2]);
          const n = transformNormal(m, b.normals[i * 3], b.normals[i * 3 + 1], b.normals[i * 3 + 2]);
          const u = b.uvs[i * 2];
          // Wavefront OBJ uses bottom-left UV origin -> flip V!
          const v = 1.0 - b.uvs[i * 2 + 1];
          objLines.push(`v ${p[0].toFixed(6)} ${p[1].toFixed(6)} ${p[2].toFixed(6)}`);
          objLines.push(`vt ${u.toFixed(6)} ${v.toFixed(6)}`);
          objLines.push(`vn ${n[0].toFixed(6)} ${n[1].toFixed(6)} ${n[2].toFixed(6)}`);
        }
        for (let i = 0; i < vertCount; i += 3) {
          const a = vOffset + i, bIdx = vOffset + i + 1, c = vOffset + i + 2;
          const ta = vtOffset + i, tb = vtOffset + i + 1, tc = vtOffset + i + 2;
          const na = vnOffset + i, nb = vnOffset + i + 1, nc = vnOffset + i + 2;
          objLines.push(`f ${a}/${ta}/${na} ${bIdx}/${tb}/${nb} ${c}/${tc}/${nc}`);
        }
        vOffset += vertCount;
        vtOffset += vertCount;
        vnOffset += vertCount;
      }
    }

    for (const matKey of usedMatKeys) {
      if (matKey >= 0 && extractedTextures[matKey] && extractedTextures[matKey].pngBytes) {
        const tex = extractedTextures[matKey];
        const sidecarName = `${texPrefix}_tex${matKey}.png`;
        outTextures.push({
          fileName: sidecarName,
          base64: uint8ArrayToBase64(tex.pngBytes),
        });
        mtlLines.push(
          `newmtl mat_${matKey}`,
          "Ka 1.000 1.000 1.000",
          "Kd 1.000 1.000 1.000",
          "Ks 0.040 0.040 0.040",
          "d 1.0",
          "illum 2",
          `map_Kd ${sidecarName}`,
          tex.alphaMode !== "OPAQUE" ? `map_d ${sidecarName}` : "",
          "",
        );
      } else {
        mtlLines.push(
          matKey >= 0 ? `newmtl mat_${matKey}` : "newmtl mat_default",
          "Ka 0.600 0.640 0.700",
          "Kd 0.600 0.640 0.700",
          "Ks 0.050 0.050 0.050",
          "d 1.0",
          "illum 2",
          "",
        );
      }
    }

    if (graph.totalTriangles === 0) {
      throw new Error("Export aborted: no visible 3D geometry found in model.");
    }

    return {
      objText: objLines.join("\n") + "\n",
      mtlText: mtlLines.filter((l, i, arr) => l !== "" || arr[i - 1] !== "").join("\n") + "\n",
      textures: outTextures,
      stats: {
        triangles: graph.totalTriangles,
        textures: outTextures.length,
        animations: 0,
      },
    };
  }

  async function exportSTL(data, options) {
    const scaleMultiplier = Number(options && options.scale ? options.scale : 1.0);
    const scale = BASE_SCALE * scaleMultiplier;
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

    if (tris.length === 0) {
      throw new Error("Export aborted: no visible 3D geometry found in model.");
    }

    const buf = new ArrayBuffer(84 + tris.length * 50);
    const bytes = new Uint8Array(buf);
    const dv = new DataView(buf);
    const header = "Exported by TauCode Blockbench 3D Studio";
    for (let i = 0; i < header.length && i < 80; i++) bytes[i] = header.charCodeAt(i);
    dv.setUint32(80, tris.length, true);

    let off = 84;
    for (const [nx, ny, nz, p0, p1, p2] of tris) {
      dv.setFloat32(off, nx, true); dv.setFloat32(off + 4, ny, true); dv.setFloat32(off + 8, nz, true);
      dv.setFloat32(off + 12, p0[0], true); dv.setFloat32(off + 16, p0[1], true); dv.setFloat32(off + 20, p0[2], true);
      dv.setFloat32(off + 24, p1[0], true); dv.setFloat32(off + 28, p1[1], true); dv.setFloat32(off + 32, p1[2], true);
      dv.setFloat32(off + 36, p2[0], true); dv.setFloat32(off + 40, p2[1], true); dv.setFloat32(off + 44, p2[2], true);
      dv.setUint16(off + 48, 0, true);
      off += 50;
    }

    return {
      bytes,
      stats: { triangles: tris.length, textures: 0, animations: 0 },
    };
  }

  global.BBModelExporters = {
    exportGLB,
    exportGLTF,
    exportOBJ,
    exportSTL,
    uint8ArrayToBase64,
    buildSceneGraph,
    computeWorldMatrices,
    transformPoint,
  };
})(window);
