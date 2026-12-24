// SPDX-License-Identifier: GPL-3.0-only
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PNG } from "pngjs";
import { project, projectionOptions, edge, sample, listTopLevelParts } from "./projection.js";

const CAPTURES_DIR = path.join(os.tmpdir(), "taucode-blockbench-captures");

const FONT_3X5 = {
  A: ["010", "101", "111", "101", "101"],
  B: ["110", "101", "110", "101", "110"],
  C: ["011", "100", "100", "100", "011"],
  D: ["110", "101", "101", "101", "110"],
  E: ["111", "100", "110", "100", "111"],
  F: ["111", "100", "110", "100", "100"],
  G: ["011", "100", "101", "101", "011"],
  H: ["101", "101", "111", "101", "101"],
  I: ["111", "010", "010", "010", "111"],
  K: ["101", "101", "110", "101", "101"],
  L: ["100", "100", "100", "100", "111"],
  M: ["101", "111", "101", "101", "101"],
  N: ["110", "101", "101", "101", "101"],
  O: ["010", "101", "101", "101", "010"],
  P: ["110", "101", "110", "100", "100"],
  R: ["110", "101", "110", "101", "101"],
  S: ["011", "100", "010", "001", "110"],
  T: ["111", "010", "010", "010", "010"],
  U: ["101", "101", "101", "101", "111"],
  " ": ["000", "000", "000", "000", "000"],
};

function drawLabel(png, text, ox, oy, scale = 2) {
  const s = String(text || "").toUpperCase();
  const padX = 6,
    padY = 4;
  const charW = 4 * scale;
  const boxW = padX * 2 + Math.max(0, s.length * charW - scale);
  const boxH = padY * 2 + 5 * scale;
  for (let y = oy; y < oy + boxH && y < png.height; y++) {
    for (let x = ox; x < ox + boxW && x < png.width; x++) {
      if (x < 0 || y < 0) continue;
      const off = (y * png.width + x) * 4;
      png.data[off] = Math.round(png.data[off] * 0.32 + 12 * 0.68);
      png.data[off + 1] = Math.round(png.data[off + 1] * 0.32 + 14 * 0.68);
      png.data[off + 2] = Math.round(png.data[off + 2] * 0.32 + 18 * 0.68);
      png.data[off + 3] = 255;
    }
  }
  let cx = ox + padX;
  for (const ch of s) {
    const glyph = FONT_3X5[ch] || FONT_3X5[" "];
    for (let gy = 0; gy < 5; gy++) {
      for (let gx = 0; gx < 3; gx++) {
        if (glyph[gy][gx] !== "1") continue;
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            const px = cx + gx * scale + sx;
            const py = oy + padY + gy * scale + sy;
            if (px < 0 || py < 0 || px >= png.width || py >= png.height) continue;
            const off = (py * png.width + px) * 4;
            png.data[off] = 236;
            png.data[off + 1] = 240;
            png.data[off + 2] = 246;
            png.data[off + 3] = 255;
          }
        }
      }
    }
    cx += charW;
  }
}

function rasterizeToPng(model, args = {}) {
  const { size = 1600, white = false, background = null } = args;
  const triangles = project(model, args);
  const image = new PNG({ width: size, height: size });
  if (Array.isArray(background) && background.length >= 4) {
    for (let i = 0; i < image.data.length; i += 4) {
      image.data[i] = background[0];
      image.data[i + 1] = background[1];
      image.data[i + 2] = background[2];
      image.data[i + 3] = background[3];
    }
  } else {
    image.data.fill(white ? 255 : 0);
  }
  const depth = new Float64Array(size * size).fill(-Infinity);
  const translucent = new Map();
  let work = 0;
  let translucentCount = 0;
  const MAX_TRANSLUCENT_FRAGMENTS = 16000000;
  for (const f of triangles) {
    const [a, b, c] = f.points,
      area = edge(a, b, c);
    const xmin = Math.max(0, Math.ceil(f.left - 0.5)),
      xmax = Math.min(size - 1, Math.floor(f.right - 0.5));
    const ymin = Math.max(0, Math.ceil(f.top - 0.5)),
      ymax = Math.min(size - 1, Math.floor(f.bottom - 0.5));
    if (xmin > xmax || ymin > ymax) continue;
    work += (xmax - xmin + 1) * (ymax - ymin + 1);
    if (work > 250000000) throw Error("Reduce size or geometric complexity");
    for (let y = ymin; y <= ymax; y++)
      for (let x = xmin; x <= xmax; x++) {
        const p = [x + 0.5, y + 0.5];
        const u = edge(b, c, p) / area,
          v = edge(c, a, p) / area,
          w = 1 - u - v;
        if (Math.min(u, v, w) < -1e-9) continue;
        const index = y * size + x;
        const z = u * a[2] + v * b[2] + w * c[2];
        if (z <= depth[index]) continue;
        const color = sample(f.tex, u * a[3] + v * b[3] + w * c[3], u * a[4] + v * b[4] + w * c[4]);
        const alpha = color[3];
        if (alpha === 0) continue;
        if (alpha === 255) {
          depth[index] = z;
          for (let i = 0; i < 3; i++) image.data[index * 4 + i] = Math.round(f.light * color[i]);
          image.data[index * 4 + 3] = 255;
        } else if (translucentCount < MAX_TRANSLUCENT_FRAGMENTS) {
          let list = translucent.get(index);
          if (!list) {
            list = [];
            translucent.set(index, list);
          }
          list.push(z, Math.round(f.light * color[0]), Math.round(f.light * color[1]), Math.round(f.light * color[2]), alpha);
          translucentCount++;
        }
      }
  }
  // Composite semi-transparent fragments strictly back-to-front over the nearest opaque pixel
  // (order-independent, preserves partial transparency so interior geometry & clipping remain visible).
  for (const [index, list] of translucent.entries()) {
    const opaqueZ = depth[index];
    const visible = [];
    for (let i = 0; i < list.length; i += 5) {
      if (list[i] > opaqueZ) visible.push([list[i], list[i + 1], list[i + 2], list[i + 3], list[i + 4]]);
    }
    if (!visible.length) continue;
    visible.sort((p, q) => p[0] - q[0]);
    const off = index * 4;
    let dstR = image.data[off],
      dstG = image.data[off + 1],
      dstB = image.data[off + 2],
      dstA = image.data[off + 3] / 255;
    for (const [, sr, sg, sb, saByte] of visible) {
      const sa = saByte / 255;
      const outA = sa + dstA * (1 - sa);
      if (outA > 0) {
        dstR = (sr * sa + dstR * dstA * (1 - sa)) / outA;
        dstG = (sg * sa + dstG * dstA * (1 - sa)) / outA;
        dstB = (sb * sa + dstB * dstA * (1 - sa)) / outA;
        dstA = outA;
      }
    }
    image.data[off] = Math.round(dstR);
    image.data[off + 1] = Math.round(dstG);
    image.data[off + 2] = Math.round(dstB);
    image.data[off + 3] = Math.round(dstA * 255);
  }
  return image;
}

const ANGLE_MAP = {
  iso: { view: "three-quarter", label: "ISO" },
  "three-quarter": { view: "three-quarter", label: "ISO" },
  iso_back: { view: "three-quarter-back", label: "ISO BACK" },
  "three-quarter-back": { view: "three-quarter-back", label: "ISO BACK" },
  front: { view: "front", label: "FRONT" },
  back: { view: "back", label: "BACK" },
  left: { view: "left", label: "LEFT" },
  right: { view: "right", label: "RIGHT" },
  top: { view: "top", label: "TOP" },
  bottom: { view: "bottom", label: "BOTTOM" },
  current: { view: "three-quarter", label: "ISO" },
};

const ALL_GRID = [
  { view: "three-quarter", label: "ISO" },
  { view: "front", label: "FRONT" },
  { view: "back", label: "BACK" },
  { view: "top", label: "TOP" },
  { view: "three-quarter-back", label: "ISO BACK" },
  { view: "left", label: "LEFT" },
  { view: "right", label: "RIGHT" },
  { view: "bottom", label: "BOTTOM" },
];

export const pngTool = {
  name: "bb_export_png",
  description:
    "Render a static orthographic PNG with embedded textures and full alpha transparency, without a viewer. Default transparent 1600 px. Choose a new output path.",
  inputSchema: {
    type: "object",
    properties: projectionOptions,
    required: ["filePath", "outputPath"],
    additionalProperties: false,
  },
};

export function renderPng(model, args = {}) {
  return PNG.sync.write(rasterizeToPng(model, args));
}

export function renderOfflineViewport(
  model,
  {
    angle = "all",
    isolate = undefined,
    exclude = undefined,
    group = undefined,
    element = undefined,
    focus = undefined,
    center = undefined,
    zoom = undefined,
    yaw = undefined,
    pitch = undefined,
    cellSize = 384,
    white = false,
  } = {},
) {
  const resolvedIsolate = isolate || group || element || undefined;
  const availableParts = listTopLevelParts(model);
  const bg = white ? [255, 255, 255, 255] : [30, 33, 40, 255];
  const hasCustomCamera = yaw !== undefined || pitch !== undefined;
  const reqAngle = hasCustomCamera ? "custom" : String(angle || "all").toLowerCase();
  const safeCell = Math.max(128, Math.min(1024, Math.round(Number(cellSize) || 384)));

  let outPng;
  let finalAngle = reqAngle;

  if (reqAngle === "all") {
    const cols = 4,
      rows = 2;
    outPng = new PNG({ width: cols * safeCell, height: rows * safeCell });
    for (let i = 0; i < outPng.data.length; i += 4) {
      outPng.data[i] = bg[0];
      outPng.data[i + 1] = bg[1];
      outPng.data[i + 2] = bg[2];
      outPng.data[i + 3] = 255;
    }
    for (let idx = 0; idx < ALL_GRID.length; idx++) {
      const cell = ALL_GRID[idx];
      const rendered = rasterizeToPng(model, {
        view: cell.view,
        size: safeCell,
        isolate: resolvedIsolate,
        exclude,
        focus,
        center,
        zoom,
        background: bg,
      });
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const ox = col * safeCell;
      const oy = row * safeCell;
      for (let y = 0; y < safeCell; y++) {
        const srcStart = y * safeCell * 4;
        const dstStart = ((oy + y) * outPng.width + ox) * 4;
        rendered.data.copy(outPng.data, dstStart, srcStart, srcStart + safeCell * 4);
      }
      drawLabel(outPng, cell.label, ox + 8, oy + 8, safeCell >= 384 ? 2 : 1);
    }
    // Draw subtle 1px grid dividers between cells.
    const setDivider = (x, y) => {
      const off = (y * outPng.width + x) * 4;
      outPng.data[off] = 58;
      outPng.data[off + 1] = 63;
      outPng.data[off + 2] = 74;
      outPng.data[off + 3] = 255;
    };
    for (let c = 1; c < cols; c++) {
      const x = c * safeCell;
      for (let y = 0; y < outPng.height; y++) setDivider(x, y);
    }
    for (let r = 1; r < rows; r++) {
      const y = r * safeCell;
      for (let x = 0; x < outPng.width; x++) setDivider(x, y);
    }
  } else {
    const spec = ANGLE_MAP[reqAngle] || ANGLE_MAP.iso;
    finalAngle = hasCustomCamera ? "custom" : reqAngle in ANGLE_MAP ? reqAngle : "iso";
    const singleSize = Math.max(256, Math.min(1600, Math.round(Number(cellSize) || 768)));
    outPng = rasterizeToPng(model, {
      view: spec.view,
      size: singleSize,
      isolate: resolvedIsolate,
      exclude,
      focus,
      center,
      zoom,
      yaw,
      pitch,
      background: bg,
    });
    drawLabel(outPng, hasCustomCamera ? "CUSTOM" : spec.label, 10, 10, 2);
  }

  const bytes = PNG.sync.write(outPng);
  if (!fs.existsSync(CAPTURES_DIR)) fs.mkdirSync(CAPTURES_DIR, { recursive: true });
  const safeAngle = finalAngle.replace(/[^a-z0-9_-]/gi, "_");
  const isoLabel = Array.isArray(resolvedIsolate) ? resolvedIsolate.join("_") : resolvedIsolate;
  const safePart = isoLabel ? `_part_${String(isoLabel).replace(/[^a-z0-9_-]/gi, "_").slice(0, 40)}` : "";
  const savedPath = path.join(CAPTURES_DIR, `render_${Date.now()}_${safeAngle}${safePart}.png`);
  fs.writeFileSync(savedPath, bytes);

  return {
    base64: bytes.toString("base64"),
    mimeType: "image/png",
    savedPath,
    width: outPng.width,
    height: outPng.height,
    angle: finalAngle,
    isolate: resolvedIsolate,
    exclude,
    focus,
    zoom,
    availableParts,
    renderer: "offline-png",
  };
}

export function renderOfflineViewportPerElement(model, args = {}) {
  const full = renderOfflineViewport(model, { ...args, isolate: undefined });
  const parts = [];
  const partNames = (full.availableParts || []).slice(0, 12);
  for (const partName of partNames) {
    try {
      const capture = renderOfflineViewport(model, {
        ...args,
        angle: args.angle || "all",
        isolate: partName,
        cellSize: Math.min(Number(args.cellSize) || 320, 384),
      });
      parts.push({ name: partName, capture });
    } catch {
      // Skip empty/hidden top-level groups gracefully.
    }
  }
  return { full, parts };
}

export function exportPng(model, args) {
  if (!/\.png$/i.test(args.outputPath)) throw Error("Expected .png output");
  const bytes = renderPng(model, args);
  fs.writeFileSync(args.outputPath, bytes, { flag: "wx" });
  return { outputPath: args.outputPath, bytes: bytes.length };
}
