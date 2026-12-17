// SPDX-License-Identifier: GPL-3.0-only
// Browser-adapted offline PNG (PR #2) & SVG (PR #3) orthographic exporters for TauCode Editor
(function (global) {
  "use strict";

  const views = {
    front: [0, 0, 1],
    back: [0, 0, -1],
    left: [-1, 0, 0],
    right: [1, 0, 0],
    top: [0, 1, 0],
    bottom: [0, -1, 0],
    "three-quarter": [1, 0.82, 1.5],
  };

  const dot = (a, b) => a.reduce((n, x, i) => n + x * b[i], 0);
  const unit = (a) => {
    const m = Math.hypot(...a) || 1;
    return a.map((x) => x / m);
  };
  const cross = ([x, y, z], [i, j, k]) => [y * k - z * j, z * i - x * k, x * j - y * i];
  const edge = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);

  function visible(data) {
    const hidden = new Set();
    const groups = new Map((data.groups || []).map((g) => [g.uuid, g]));
    function walk(item, off = false) {
      if (typeof item === "string") {
        if (off) hidden.add(item);
        return;
      }
      if (!item) return;
      for (const c of item.children || []) {
        walk(c, off || item.visibility === false || groups.get(item.uuid)?.visibility === false);
      }
    }
    for (const item of data.outliner || []) walk(item);
    return {
      ...data,
      elements: (data.elements || []).filter(
        (e) => !hidden.has(e.uuid) && ["cube", "mesh"].includes(e.type || "cube")
      ),
    };
  }

  function decodePngDataUrl(source) {
    return new Promise((resolve, reject) => {
      if (!source || !source.startsWith("data:image/png;base64,")) {
        reject(new Error("Embed PNG textures before export"));
        return;
      }
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, w, h);
        resolve({ width: w, height: h, data: imgData.data });
      };
      img.onerror = () => reject(new Error("Failed to decode embedded PNG texture"));
      img.src = source;
    });
  }

  async function decodeTextures(list) {
    let pixels = 0;
    const out = [];
    for (const t of list) {
      const tex = await decodePngDataUrl(t.source);
      pixels += tex.width * tex.height;
      if (pixels > 16000000) throw new Error("Texture budget exceeded");
      out.push(tex);
    }
    return out;
  }

  function sample(tex, u, v) {
    if (!tex) return [174, 193, 208, 255];
    const pixel = (a, n) => Math.max(0, Math.min(n - 1, Math.floor(a * n)));
    const i = 4 * (pixel(v, tex.height) * tex.width + pixel(u, tex.width));
    return [tex.data[i], tex.data[i + 1], tex.data[i + 2], tex.data[i + 3]];
  }

  async function project(data, { view = "three-quarter", size = 1600 } = {}) {
    if (!Object.prototype.hasOwnProperty.call(views, view) || !Number.isInteger(size) || size < 128 || size > 4096) {
      throw new Error("Invalid view or size");
    }
    const { buildSceneGraph, computeWorldMatrices, transformPoint } = global.BBModelExporters;
    const z = unit(views[view]);
    const x = z[1] === 1 || z[1] === -1 ? [1, 0, 0] : unit(cross([0, 1, 0], z));
    const y = cross(x, z);
    const graph = buildSceneGraph(visible(data), 1);
    if (graph.totalTriangles > 30000) throw new Error("Use a smaller low-poly model");
    const mats = computeWorldMatrices(graph.nodes);
    const maps = await decodeTextures(graph.texturesList);

    const triangles = [];
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
    for (const node of graph.nodes) {
      for (const [key, bucket] of node.buckets || []) {
        const { positions, uvs } = bucket;
        for (let k = 0; k < positions.length; k += 9) {
          const points = [k, k + 3, k + 6].map((i) => {
            const p = transformPoint(mats[node.index], positions[i], positions[i + 1], positions[i + 2]);
            const a = dot(p, x);
            const h = dot(p, y);
            l = Math.min(l, a);
            r = Math.max(r, a);
            t = Math.min(t, h);
            b = Math.max(b, h);
            return [a, h, dot(p, z), uvs[(2 * i) / 3], uvs[(2 * i) / 3 + 1]];
          });
          if (Math.abs(edge(points[0], points[1], points[2])) < 1e-10) continue;
          if (edge(points[0], points[1], points[2]) < 0) points.reverse();
          const [a, c, d] = points;
          const normal = unit(
            cross(
              c.slice(0, 3).map((v, i) => v - a[i]),
              d.slice(0, 3).map((v, i) => v - a[i])
            )
          );
          const light = 0.72 + 0.28 * dot(normal, [-0.35, -0.55, 0.75]);
          triangles.push({ points, light, tex: maps[key], name: node.name });
        }
      }
    }
    if (!triangles.length || !Number.isFinite(l + r + t + b)) throw new Error("No visible geometry");
    const scale = (size * 0.9) / Math.max(r - l, b - t);
    for (const tri of triangles) {
      for (const p of tri.points) {
        p[0] = (p[0] - (r + l) / 2) * scale + size / 2;
        p[1] = (p[1] - (b + t) / 2) * scale + size / 2;
        p[2] *= scale;
      }
      const xs = tri.points.map((p) => p[0]);
      const ys = tri.points.map((p) => p[1]);
      tri.left = Math.min(...xs);
      tri.right = Math.max(...xs);
      tri.top = Math.min(...ys);
      tri.bottom = Math.max(...ys);
    }
    return triangles;
  }

  // --- PNG Software Rasterizer (PR #2) ---
  async function exportPNG(model, args = {}) {
    const size = args.size || 1600;
    const white = Boolean(args.white);
    const view = args.view || "three-quarter";
    const triangles = await project(model, { view, size });

    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(size, size);
    image.data.fill(white ? 255 : 0);

    const depth = new Float64Array(size * size).fill(-Infinity);
    let work = 0;
    for (const f of triangles) {
      const [a, b, c] = f.points;
      const area = edge(a, b, c);
      const xmin = Math.max(0, Math.ceil(f.left - 0.5));
      const xmax = Math.min(size - 1, Math.floor(f.right - 0.5));
      const ymin = Math.max(0, Math.ceil(f.top - 0.5));
      const ymax = Math.min(size - 1, Math.floor(f.bottom - 0.5));
      work += (xmax - xmin + 1) * (ymax - ymin + 1);
      if (work > 250000000) throw new Error("Reduce size or geometric complexity");
      for (let y = ymin; y <= ymax; y++) {
        for (let x = xmin; x <= xmax; x++) {
          const p = [x + 0.5, y + 0.5];
          const u = edge(b, c, p) / area;
          const v = edge(c, a, p) / area;
          const w = 1 - u - v;
          if (Math.min(u, v, w) < -1e-9) continue;
          const index = y * size + x;
          const z = u * a[2] + v * b[2] + w * c[2];
          if (z <= depth[index]) continue;
          const color = sample(f.tex, u * a[3] + v * b[3] + w * c[3], u * a[4] + v * b[4] + w * c[4]);
          if (color[3] < 128) continue;
          depth[index] = z;
          for (let i = 0; i < 3; i++) image.data[index * 4 + i] = Math.round(f.light * color[i]);
          image.data[index * 4 + 3] = 255;
        }
      }
    }

    ctx.putImageData(image, 0, 0);
    const dataUrl = canvas.toDataURL("image/png");
    const base64 = dataUrl.slice("data:image/png;base64,".length);
    return { base64, width: size, height: size, triangles: triangles.length };
  }

  // --- SVG Vector & Hidden-Line Exporter (PR #3) ---
  const eps = 1e-7;
  function clip(poly, distance) {
    const out = [];
    let a = poly[poly.length - 1];
    let da = distance(a);
    for (const b of poly) {
      const db = distance(b);
      if ((da >= 0) !== (db >= 0)) out.push(a.map((v, i) => v + ((b[i] - v) * da) / (da - db)));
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
    return String(s || "part").replace(/[^A-Za-z0-9_-]/g, "_");
  }

  async function exportSVG(data, args = {}) {
    const size = args.size || 1600;
    const style = args.style || "shaded";
    const white = Boolean(args.white);
    const view = args.view || "three-quarter";
    if (!["shaded", "flat", "line"].includes(style)) throw new Error("Invalid style");

    const projected = await project(data, { view, size });
    const faces = projected.filter((f) => {
      const uv = (i) => f.points.reduce((n, p) => n + p[i] / 3, 0);
      f.rgb = sample(f.tex, uv(3), uv(4));
      return f.rgb[3] >= 128;
    });
    if (faces.length > 6500) throw new Error("SVG limited to 6500 projected triangles");

    const edges = new Map();
    if (style === "line") {
      for (const f of faces) {
        for (const e of edgesOf(f)) {
          const prev = edges.get(e.key);
          if (
            prev &&
            prev.name === f.name &&
            f.points.every((p) => Math.abs(depth(prev.points, p) - p[2]) < eps)
          ) {
            edges.set(e.key, false);
          } else if (prev === undefined) {
            edges.set(e.key, f);
          }
        }
      }
    }

    const groups = new Map();
    let work = 0;
    for (let i = 0; i < faces.length; i++) {
      const f = faces[i];
      let pieces = [f.points];
      for (let j = 0; j < faces.length && pieces.length; j++) {
        const g = faces[j];
        if (i === j || f.left >= g.right || f.right <= g.left || f.top >= g.bottom || f.bottom <= g.top) {
          continue;
        }
        work += pieces.length;
        if (work > 2500000) throw new Error("Excessive SVG clipping complexity");
        pieces = pieces.flatMap((poly) => subtract(poly, g.points, j < i ? eps : -eps));
      }
      if (!pieces.length) continue;
      const paths = groups.get(f.name) || [];
      if (style === "line") {
        for (const { p, q, key: k } of edgesOf(f)) {
          if (edges.get(k) === false) continue;
          for (const poly of pieces) {
            for (let n = 0; n < poly.length; n++) {
              const a = poly[n];
              const b = poly[(n + 1) % poly.length];
              if (Math.abs(edge(p, q, a)) < eps && Math.abs(edge(p, q, b)) < eps && xy(a) !== xy(b)) {
                paths.push('<path d="M' + xy(a) + "L" + xy(b) + '"/>');
              }
            }
          }
        }
      } else {
        const color = f.rgb
          .slice(0, 3)
          .map((v) => Math.round(v * (style === "shaded" ? f.light : 1)))
          .join(",");
        const d = pieces.map((poly) => "M" + poly.map(xy).join("L") + "Z").join("");
        paths.push('<path fill="rgb(' + color + ')" d="' + d + '"/>');
      }
      if (paths.length) groups.set(f.name, paths);
    }

    if (!groups.size) throw new Error("No visible paths");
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
    if (style === "line") {
      svg.push('<g fill="none" stroke="#172739" stroke-linecap="round" stroke-width="' + size / 850 + '">');
    }
    let id = 0;
    for (const [name, paths] of groups) {
      svg.push('<g id="part-' + ++id + "-" + escaped(name) + '">', ...paths, "</g>");
    }
    if (style === "line") svg.push("</g>");
    const svgText = svg.join("\n") + "\n</svg>\n";
    return { svgText, style, groups: groups.size, faces: faces.length };
  }

  global.BBModelRenderExporters = { exportPNG, exportSVG };
})(window);
