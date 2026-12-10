import crypto from "node:crypto";
import { PNG } from "pngjs";

function parseHexColor(hex, defaultAlpha = 255) {
  if (Array.isArray(hex)) return [Number(hex[0]) || 0, Number(hex[1]) || 0, Number(hex[2]) || 0, hex[3] !== undefined ? Number(hex[3]) : defaultAlpha];
  const c = String(hex || "#ffffff").replace(/^#/, "").trim();
  if (c.length === 3) return [parseInt(c[0]+c[0], 16), parseInt(c[1]+c[1], 16), parseInt(c[2]+c[2], 16), defaultAlpha];
  if (c.length === 6) return [parseInt(c.slice(0,2), 16), parseInt(c.slice(2,4), 16), parseInt(c.slice(4,6), 16), defaultAlpha];
  if (c.length === 8) return [parseInt(c.slice(0,2), 16), parseInt(c.slice(2,4), 16), parseInt(c.slice(4,6), 16), parseInt(c.slice(6,8), 16)];
  return [200, 200, 200, defaultAlpha];
}
const clampByte = (v) => Math.max(0, Math.min(255, Math.round(v)));
function setPixel(png, x, y, rgba) {
  const px = Math.floor(x), py = Math.floor(y);
  if (px < 0 || py < 0 || px >= png.width || py >= png.height) return;
  const idx = (png.width * py + px) << 2;
  png.data[idx] = clampByte(rgba[0]); png.data[idx+1] = clampByte(rgba[1]); png.data[idx+2] = clampByte(rgba[2]); png.data[idx+3] = clampByte(rgba[3]);
}
const hash2D = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123; return n - Math.floor(n); };

function applyOpToRect(png, op, rx, ry, rw, rh) {
  const base = parseHexColor(op.color || "#808080"), sec = parseHexColor(op.secondaryColor || "#404040"), type = op.type || "fill";
  if (type === "fill" || type === "rect") {
    const x0 = op.x !== undefined ? rx + Math.floor(op.x) : rx, y0 = op.y !== undefined ? ry + Math.floor(op.y) : ry;
    const w = op.w !== undefined ? Math.floor(op.w) : rw, h = op.h !== undefined ? Math.floor(op.h) : rh;
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) setPixel(png, x, y, base);
  } else if (type === "border") {
    const th = Math.max(1, Math.floor(op.thickness || 1));
    for (let y = ry; y < ry + rh; y++) for (let x = rx; x < rx + rw; x++) if (x < rx + th || x >= rx + rw - th || y < ry + th || y >= ry + rh - th) setPixel(png, x, y, base);
  } else if (type === "pixel") {
    setPixel(png, rx + (op.x || 0), ry + (op.y || 0), base);
  } else if (type === "noise" || type === "stone") {
    const s = Number(op.strength || 18);
    for (let y = ry; y < ry + rh; y++) for (let x = rx; x < rx + rw; x++) { const d = (hash2D(x, y) - 0.5) * 2 * s; setPixel(png, x, y, [base[0]+d, base[1]+d, base[2]+d, base[3]]); }
  } else if (type === "brick") {
    const bh = Math.max(2, Math.floor(op.brickHeight || 3)), bw = Math.max(3, Math.floor(op.brickWidth || 6));
    for (let y = 0; y < rh; y++) {
      const row = Math.floor(y / bh), mY = y % bh === 0, off = (row % 2) * Math.floor(bw / 2);
      for (let x = 0; x < rw; x++) {
        if (mY || (x + off) % bw === 0) setPixel(png, rx + x, ry + y, sec);
        else { const j = (hash2D(row, Math.floor((x + off) / bw)) - 0.5) * 24; setPixel(png, rx + x, ry + y, [base[0]+j, base[1]+j, base[2]+j, base[3]]); }
      }
    }
  } else if (type === "wood") {
    for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
      const g = (hash2D(Math.floor(x / 2), y) - 0.5) * 18;
      setPixel(png, rx + x, ry + y, y % 4 === 0 ? [base[0]-28, base[1]-24, base[2]-20, base[3]] : [base[0]+g, base[1]+g, base[2]+g, base[3]]);
    }
  } else if (type === "stripes") {
    const sw = Math.max(1, Math.floor(op.stripeWidth || 2)), horiz = Boolean(op.horizontal);
    for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) setPixel(png, rx + x, ry + y, Math.floor((horiz ? y : x) / sw) % 2 === 0 ? base : sec);
  } else if (type === "checker") {
    const cell = Math.max(1, Math.floor(op.cellSize || 2));
    for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) setPixel(png, rx + x, ry + y, (Math.floor(x / cell) + Math.floor(y / cell)) % 2 === 0 ? base : sec);
  } else if (type === "gradient") {
    for (let y = 0; y < rh; y++) {
      const t = rh > 1 ? y / (rh - 1) : 0;
      const col = [base[0]+(sec[0]-base[0])*t, base[1]+(sec[1]-base[1])*t, base[2]+(sec[2]-base[2])*t, base[3]+(sec[3]-base[3])*t];
      for (let x = 0; x < rw; x++) setPixel(png, rx + x, ry + y, col);
    }
  }
}

const decodeTexturePng = (texObj, fw, fh) => texObj && texObj.source && texObj.source.startsWith("data:image/png;base64,") ? PNG.sync.read(Buffer.from(texObj.source.slice(22), "base64")) : new PNG({ width: fw || 64, height: fh || 64 });
const encodeTexturePng = (png) => `data:image/png;base64,${PNG.sync.write(png).toString("base64")}`;

export function createOrUpdateTexture(model, { name = "texture", width, height, background = "#2a2d35", ops = [], index } = {}) {
  const w = width || (model.resolution && model.resolution.width) || 64, h = height || (model.resolution && model.resolution.height) || 64;
  let png;
  if (index !== undefined && model.textures[index]) png = decodeTexturePng(model.textures[index], w, h);
  else {
    png = new PNG({ width: w, height: h }); const bg = parseHexColor(background);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) setPixel(png, x, y, bg);
  }
  for (const op of ops) applyOpToRect(png, op, op.region ? Math.floor(op.region[0]) : 0, op.region ? Math.floor(op.region[1]) : 0, op.region ? Math.floor(op.region[2]) : png.width, op.region ? Math.floor(op.region[3]) : png.height);
  const dataUrl = encodeTexturePng(png);
  if (index !== undefined && model.textures[index]) {
    Object.assign(model.textures[index], { source: dataUrl, width: png.width, height: png.height, uv_width: png.width, uv_height: png.height });
    return { index, name: model.textures[index].name, width: png.width, height: png.height };
  }
  const newIdx = model.textures.length;
  model.textures.push({ path: "", name: name.endsWith(".png") ? name : `${name}.png`, folder: "", namespace: "", id: String(newIdx), width: png.width, height: png.height, uv_width: png.width, uv_height: png.height, particle: newIdx === 0, visible: true, mode: "bitmap", saved: true, uuid: crypto.randomUUID(), source: dataUrl });
  return { index: newIdx, name, width: png.width, height: png.height };
}

export function paintUvBatch(model, items = []) {
  const pngCache = new Map();
  let paintedFaces = 0, paintedElements = 0;
  for (const item of items) {
    const names = Array.isArray(item.elements) ? item.elements : [item.elementName];
    const targetFaces = (item.faces || ["all"]).includes("all") ? ["north", "south", "east", "west", "up", "down"] : item.faces;
    for (const elName of names) {
      const el = model.elements.find((e) => e.name === elName || e.uuid === elName);
      if (!el || el.type === "mesh") continue;
      paintedElements++;
      for (const fname of targetFaces) {
        const f = el.faces && el.faces[fname];
        if (!f || f.texture === null || !Array.isArray(f.uv)) continue;
        const texIdx = typeof f.texture === "number" ? f.texture : 0;
        if (!model.textures[texIdx]) createOrUpdateTexture(model, { name: `texture_${texIdx}`, width: model.resolution.width, height: model.resolution.height });
        if (!pngCache.has(texIdx)) pngCache.set(texIdx, decodeTexturePng(model.textures[texIdx], model.resolution.width, model.resolution.height));
        const png = pngCache.get(texIdx);
        const u1 = Math.floor(Math.min(f.uv[0], f.uv[2])), v1 = Math.floor(Math.min(f.uv[1], f.uv[3])), u2 = Math.ceil(Math.max(f.uv[0], f.uv[2])), v2 = Math.ceil(Math.max(f.uv[1], f.uv[3]));
        const rw = Math.max(1, u2 - u1), rh = Math.max(1, v2 - v1);
        for (const op of item.ops || []) applyOpToRect(png, op, u1, v1, rw, rh);
        paintedFaces++;
      }
    }
  }
  for (const [texIdx, png] of pngCache.entries()) Object.assign(model.textures[texIdx], { source: encodeTexturePng(png), width: png.width, height: png.height, uv_width: png.width, uv_height: png.height });
  return { paintedElements, paintedFaces };
}

export function paintUvFace(model, { elementName, faces = ["all"], ops = [] }) {
  const el = model.elements.find((e) => e.name === elementName || e.uuid === elementName);
  if (!el) throw new Error(`Element "${elementName}" not found.`);
  return paintUvBatch(model, [{ elementName, faces, ops }]);
}
