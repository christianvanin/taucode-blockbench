// SPDX-License-Identifier: GPL-3.0-only
import fs from "node:fs";
import { edge, project, projectionOptions, sample } from "./projection.js";

export const svgTool = {
  name: "bb_export_svg",
  description:
    "Save a static orthographic SVG with editable visible polygons or hidden-line paths. Flat color samples each triangle at its UV centroid. Use embedded PNGs and a new output file.",
  inputSchema: {
    type: "object",
    properties: { ...projectionOptions, style: { type: "string", enum: ["shaded", "flat", "line"] } },
    required: ["filePath", "outputPath"],
    additionalProperties: false,
  },
};
const eps = 1e-7;
function clip(poly, distance) {
  const out = [];
  let a = poly.at(-1),
    da = distance(a);
  for (const b of poly) {
    const db = distance(b);
    if (da >= 0 !== db >= 0) out.push(a.map((v, i) => v + ((b[i] - v) * da) / (da - db)));
    if (db >= 0) out.push(b);
    a = b;
    da = db;
  }
  return out;
}
function depth([a, b, c], p) {
  return (a[2] * edge(b, c, p) + b[2] * edge(c, a, p) + c[2] * edge(a, b, p)) / edge(a, b, c);
}
function area(poly) {
  let sum = 0;
  for (let i = 2; i < poly.length; i++) sum += edge(poly[0], poly[i - 1], poly[i]);
  return sum;
}
// Subtract only the part of a convex polygon that lies behind the other
// triangle. The depth difference is affine, even for intersecting faces.
function subtract(poly, other, bias) {
  const planes = other.map((a, i) => (p) => edge(a, other[(i + 1) % 3], p));
  planes.push((p) => depth(other, p) - p[2] + bias);
  const outside = [];
  let inside = poly;
  for (const plane of planes) {
    const piece = clip(inside, (p) => -plane(p));
    if (area(piece) > eps) outside.push(piece);
    inside = clip(inside, plane);
    if (area(inside) <= eps) return [poly];
  }
  return outside;
}
const fmt = (n) => Number(n.toFixed(4));
const xy = (p) => fmt(p[0]) + "," + fmt(p[1]);
const key = (p) => p.slice(0, 3).map(fmt).join(",");
function edgesOf(face) {
  return face.points.map((p, i) => {
    const q = face.points[(i + 1) % 3];
    return { p, q, key: [key(p), key(q)].sort().join("|") };
  });
}
function escaped(s) {
  return s.replace(/[^A-Za-z0-9_-]/g, "_");
}
export function renderSvg(data, args = {}) {
  const { size = 1600, style = "shaded", white = false } = args;
  if (!["shaded", "flat", "line"].includes(style)) throw Error("Invalid style");
  const faces = project(data, args).filter((f) => {
    const uv = (i) => f.points.reduce((n, p) => n + p[i] / 3, 0);
    f.rgb = sample(f.tex, uv(3), uv(4));
    return f.rgb[3] >= 128;
  });
  if (faces.length > 6500) throw Error("SVG limited to 6500 projected triangles");
  const edges = new Map();
  if (style === "line")
    for (const f of faces)
      for (const e of edgesOf(f)) {
        const prev = edges.get(e.key);
        if (
          prev &&
          prev.name === f.name &&
          f.points.every((p) => Math.abs(depth(prev.points, p) - p[2]) < eps)
        )
          edges.set(e.key, false);
        else if (prev === undefined) edges.set(e.key, f);
      }
  const groups = new Map();
  let work = 0;
  for (const [i, f] of faces.entries()) {
    let pieces = [f.points];
    for (let j = 0; j < faces.length && pieces.length; j++) {
      const g = faces[j];
      if (i === j || f.left >= g.right || f.right <= g.left || f.top >= g.bottom || f.bottom <= g.top)
        continue;
      work += pieces.length;
      if (work > 2500000) throw Error("Excessive SVG clipping complexity");
      pieces = pieces.flatMap((poly) => subtract(poly, g.points, j < i ? eps : -eps));
    }
    if (!pieces.length) continue;
    const paths = groups.get(f.name) || [];
    if (style === "line") {
      // Keep original edges only. Clipping and triangulation must not add lines.
      for (const { p, q, key: k } of edgesOf(f)) {
        if (edges.get(k) === false) continue;
        for (const poly of pieces)
          for (let n = 0; n < poly.length; n++) {
            const a = poly[n],
              b = poly[(n + 1) % poly.length];
            if (Math.abs(edge(p, q, a)) < eps && Math.abs(edge(p, q, b)) < eps && xy(a) !== xy(b))
              paths.push('<path d="M' + xy(a) + "L" + xy(b) + '"/>');
          }
      }
    } else {
      const color = Array.from(f.rgb.slice(0, 3), (v) =>
        Math.round(v * (style === "shaded" ? f.light : 1)),
      ).join(",");
      const d = pieces.map((poly) => "M" + poly.map(xy).join("L") + "Z").join("");
      paths.push('<path fill="rgb(' + color + ')" d="' + d + '"/>');
    }
    if (paths.length) groups.set(f.name, paths);
  }
  if (!groups.size) throw Error("No visible paths");
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      size +
      '" height="' +
      size +
      '" viewBox="0 0 ' +
      size +
      " " +
      size +
      '">',
  ];
  if (white) svg.push('<rect width="100%" height="100%" fill="white"/>');
  if (style === "line")
    svg.push('<g fill="none" stroke="#172739" stroke-linecap="round" stroke-width="' + size / 850 + '">');
  let id = 0;
  for (const [name, paths] of groups)
    svg.push('<g id="part-' + ++id + "-" + escaped(name) + '">', ...paths, "</g>");
  if (style === "line") svg.push("</g>");
  return svg.join("\n") + "\n</svg>\n";
}
export function exportSvg(data, args) {
  if (!/\.svg$/i.test(args.outputPath)) throw Error("Expected .svg output");
  const svg = renderSvg(data, args);
  fs.writeFileSync(args.outputPath, svg, { flag: "wx" });
  return { outputPath: args.outputPath, bytes: Buffer.byteLength(svg) };
}
