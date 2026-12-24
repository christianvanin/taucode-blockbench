// SPDX-License-Identifier: GPL-3.0-only
import { addCubes, addGroup } from "./bbmodel-engine.js";

const SHAPE_TYPES = ["cylinder", "prism", "octagon", "cone", "torus", "ring", "sphere", "arch"];
const AXES = ["x", "y", "z"];

export const shapeTool = {
  name: "bb_generate_shape",
  description:
    "Procedural Shape Generator (inspired by Blockbench's shape_generator plugin): builds cylinders, prisms, octagons, cones/frustums, tori, rings, spheres, and arches out of grouped low-poly cubes.",
  inputSchema: {
    type: "object",
    properties: {
      filePath: { type: "string", description: "Absolute path to the target .bbmodel file." },
      shape: { type: "string", enum: SHAPE_TYPES, description: "Shape type to generate." },
      name: { type: "string", description: "Base name for the group and generated cubes." },
      group: { type: "string", description: "Target outliner group name (defaults to shape_<type>)." },
      origin: {
        type: "array",
        items: { type: "number" },
        description: "Center position [x, y, z] when centered=true (default), or base start position when centered=false (default [0, 0, 0]).",
      },
      centered: {
        type: "boolean",
        description: "When true (default), centers the shape on origin along its symmetry axis. When false, starts at origin[axis] and extends positively.",
      },
      axis: { type: "string", enum: AXES, description: "Primary axis of symmetry (default 'y')." },
      radius: { type: "number", description: "Outer/major radius in model units (default 8)." },
      topRadius: { type: "number", description: "Top radius for cone/frustum (default 0)." },
      tubeRadius: { type: "number", description: "Minor tube radius for torus (default 2)." },
      height: { type: "number", description: "Total height or axial depth (default 16)." },
      thickness: { type: "number", description: "Wall/ring thickness for hollow shapes, ring, or arch (default 2)." },
      sides: { type: "number", description: "Number of radial segments (3-64, default 12; octagon forces 8)." },
      layers: { type: "number", description: "Vertical/latitude layer count for cone and sphere (2-32, default 8)." },
      arcAngle: { type: "number", description: "Span angle in degrees for arch (15-360, default 180)." },
      hollow: { type: "boolean", description: "Generate hollow shell instead of solid fill (cylinder/prism/octagon/sphere)." },
      texture: { type: "number", description: "Texture index assigned to generated cubes (default 0)." },
    },
    required: ["filePath", "shape"],
  },
};

function num(value, fallback, min, max, label) {
  const v = value === undefined || value === null ? fallback : Number(value);
  if (!Number.isFinite(v)) throw new Error(`Invalid numeric parameter "${label}".`);
  if (min !== undefined && v < min) throw new Error(`Parameter "${label}" must be >= ${min}.`);
  if (max !== undefined && v > max) throw new Error(`Parameter "${label}" must be <= ${max}.`);
  return v;
}

function round(n) {
  return Math.round(n * 1000) / 1000;
}

function rotatePointAxis(p, axis) {
  // Canonical local coordinates use Y as the primary symmetry axis.
  if (axis === "x") return [p[1], p[0], p[2]];
  if (axis === "z") return [p[0], p[2], p[1]];
  return p;
}

function makeCubeSpec({ name, cx, cy, cz, sx, sy, sz, rotYDeg = 0, origin, axis, texture }) {
  const half = [sx / 2, sy / 2, sz / 2];
  const localCenter = rotatePointAxis([cx, cy, cz], axis);
  const localSize = rotatePointAxis([sx, sy, sz], axis);
  const ox = origin[0] + localCenter[0];
  const oy = origin[1] + localCenter[1];
  const oz = origin[2] + localCenter[2];
  // rotatePointAxis swaps two axes for "x" (X<->Y) and "z" (Y<->Z), which is a reflection
  // that reverses the rotation-plane handedness; therefore X and Z need the opposite sign (-rotYDeg)
  // so every segment stays tangent to the circle on all three symmetry axes.
  const rotation =
    axis === "x"
      ? [round(-rotYDeg), 0, 0]
      : axis === "z"
        ? [0, 0, round(-rotYDeg)]
        : [0, round(rotYDeg), 0];

  return {
    name,
    from: [round(ox - localSize[0] / 2), round(oy - localSize[1] / 2), round(oz - localSize[2] / 2)],
    to: [round(ox + localSize[0] / 2), round(oy + localSize[1] / 2), round(oz + localSize[2] / 2)],
    origin: [round(ox), round(oy), round(oz)],
    rotation,
    texture,
  };
}

function addSolidRing({ cubes, baseName, yCenter, outerRadius, thickness, height, sides, origin, axis, texture, arcDeg = 360, prefix = "" }) {
  const radArc = (arcDeg * Math.PI) / 180;
  const fullCircle = arcDeg >= 359.99;
  const count = fullCircle ? sides : Math.max(1, sides);
  const stepAngle = fullCircle ? radArc / count : radArc / count;
  const isSolid = thickness >= outerRadius - 0.001;

  if (isSolid) {
    // Solid polygon approximation using radial wedges rotated around the symmetry axis.
    const chord = 2 * outerRadius * Math.tan(stepAngle / 2);
    const slicePairs = fullCircle && count % 2 === 0 ? count / 2 : count;
    const widthX = fullCircle && count % 2 === 0 ? outerRadius * 2 : outerRadius;
    for (let i = 0; i < slicePairs; i++) {
      const angle = (i + 0.5) * stepAngle;
      const deg = -(angle * 180) / Math.PI;
      const centerDist = fullCircle && count % 2 === 0 ? 0 : outerRadius / 2;
      const cx = Math.cos(angle) * centerDist;
      const cz = Math.sin(angle) * centerDist;
      cubes.push(
        makeCubeSpec({
          name: `${baseName}${prefix}_${i + 1}`,
          cx,
          cy: yCenter,
          cz,
          sx: Math.max(0.05, widthX),
          sy: Math.max(0.05, height),
          sz: Math.max(0.05, chord + 0.02),
          rotYDeg: deg,
          origin,
          axis,
          texture,
        })
      );
    }
    return;
  }

  // Hollow polygon ring made of perimeter segments.
  const midRadius = Math.max(0.05, outerRadius - thickness / 2);
  const outerChord = 2 * outerRadius * Math.tan(stepAngle / 2);
  for (let i = 0; i < count; i++) {
    const angle = (i + 0.5) * stepAngle;
    const deg = -(angle * 180) / Math.PI;
    cubes.push(
      makeCubeSpec({
        name: `${baseName}${prefix}_${i + 1}`,
        cx: Math.cos(angle) * midRadius,
        cy: yCenter,
        cz: Math.sin(angle) * midRadius,
        sx: Math.max(0.05, thickness),
        sy: Math.max(0.05, height),
        sz: Math.max(0.05, outerChord + 0.02),
        rotYDeg: deg,
        origin,
        axis,
        texture,
      })
    );
  }
}

export function buildShapeCubes(args = {}) {
  const shape = String(args.shape || "").toLowerCase();
  if (!SHAPE_TYPES.includes(shape)) {
    throw new Error(`Unsupported shape "${shape}". Expected one of: ${SHAPE_TYPES.join(", ")}.`);
  }

  const axis = String(args.axis || "y").toLowerCase();
  if (!AXES.includes(axis)) {
    throw new Error(`Unsupported axis "${axis}". Expected one of: ${AXES.join(", ")}.`);
  }

  const originIn = Array.isArray(args.origin) ? args.origin : [0, 0, 0];
  const origin = [
    num(originIn[0], 0, undefined, undefined, "origin[0]"),
    num(originIn[1], 0, undefined, undefined, "origin[1]"),
    num(originIn[2], 0, undefined, undefined, "origin[2]"),
  ];

  const baseName = String(args.name || shape).trim() || shape;
  const radius = num(args.radius, 8, 0.25, 256, "radius");
  const height = num(args.height, 16, 0.25, 512, "height");
  const thickness = num(args.thickness, 2, 0.1, 256, "thickness");
  const topRadius = num(args.topRadius, 0, 0, 256, "topRadius");
  const tubeRadius = num(args.tubeRadius, 2, 0.1, 128, "tubeRadius");
  const defaultSides = shape === "octagon" ? 8 : shape === "torus" ? 16 : 12;
  const sides = Math.round(shape === "octagon" ? 8 : num(args.sides, defaultSides, 3, 64, "sides"));
  const layers = Math.round(num(args.layers, 8, 2, 32, "layers"));
  const arcAngle = num(args.arcAngle, 180, 15, 360, "arcAngle");
  const hollow = Boolean(args.hollow);
  const centered = args.centered !== false;
  const texture = args.texture !== undefined ? Number(args.texture) : 0;

  const cubes = [];

  if (shape === "cylinder" || shape === "prism" || shape === "octagon") {
    const wall = hollow ? Math.min(thickness, radius) : radius;
    addSolidRing({
      cubes,
      baseName,
      yCenter: centered ? 0 : height / 2,
      outerRadius: radius,
      thickness: wall,
      height,
      sides,
      origin,
      axis,
      texture,
    });
  } else if (shape === "ring") {
    addSolidRing({
      cubes,
      baseName,
      yCenter: centered ? 0 : height / 2,
      outerRadius: radius,
      thickness: Math.min(thickness, radius),
      height,
      sides,
      origin,
      axis,
      texture,
    });
  } else if (shape === "arch") {
    addSolidRing({
      cubes,
      baseName,
      yCenter: centered ? 0 : height / 2,
      outerRadius: radius,
      thickness: Math.min(thickness, radius),
      height,
      sides,
      origin,
      axis,
      texture,
      arcDeg: arcAngle,
    });
  } else if (shape === "cone") {
    const layerH = height / layers;
    const yBase = centered ? -height / 2 : 0;
    for (let l = 0; l < layers; l++) {
      const t = (l + 0.5) / layers;
      const r = Math.max(0.25, radius * (1 - t) + topRadius * t);
      const yCenter = yBase + layerH * (l + 0.5);
      addSolidRing({
        cubes,
        baseName,
        yCenter,
        outerRadius: r,
        thickness: hollow ? Math.min(thickness, r) : r,
        height: layerH,
        sides,
        origin,
        axis,
        texture,
        prefix: `_l${l + 1}`,
      });
    }
  } else if (shape === "sphere") {
    const layerH = (radius * 2) / layers;
    const yShift = centered ? 0 : radius;
    for (let l = 0; l < layers; l++) {
      const yLocal = -radius + layerH * (l + 0.5);
      const r = Math.sqrt(Math.max(0, radius * radius - yLocal * yLocal));
      if (r < 0.25) continue;
      addSolidRing({
        cubes,
        baseName,
        yCenter: yShift + yLocal,
        outerRadius: r,
        thickness: hollow ? Math.min(thickness, r) : r,
        height: layerH,
        sides,
        origin,
        axis,
        texture,
        prefix: `_l${l + 1}`,
      });
    }
  } else if (shape === "torus") {
    const stepAngle = (2 * Math.PI) / sides;
    const segLen = 2 * (radius + tubeRadius) * Math.tan(stepAngle / 2);
    const tubeSize = tubeRadius * 2;
    const cy = centered ? 0 : tubeRadius;
    for (let i = 0; i < sides; i++) {
      const angle = (i + 0.5) * stepAngle;
      const deg = -(angle * 180) / Math.PI;
      cubes.push(
        makeCubeSpec({
          name: `${baseName}_${i + 1}`,
          cx: Math.cos(angle) * radius,
          cy,
          cz: Math.sin(angle) * radius,
          sx: Math.max(0.1, tubeSize),
          sy: Math.max(0.1, tubeSize),
          sz: Math.max(0.1, segLen + 0.02),
          rotYDeg: deg,
          origin,
          axis,
          texture,
        })
      );
    }
  }

  return { shape, axis, origin, sides, cubes };
}

export function generateShape(model, args = {}) {
  const built = buildShapeCubes(args);
  const groupName = String(args.group || `shape_${built.shape}`);
  addGroup(model, { name: groupName, origin: built.origin });
  const created = addCubes(model, built.cubes, groupName);
  return {
    shape: built.shape,
    group: groupName,
    axis: built.axis,
    sides: built.sides,
    cubeCount: created.length,
    cubes: created.map((c) => c.name),
  };
}
