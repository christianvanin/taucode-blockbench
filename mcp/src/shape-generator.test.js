// SPDX-License-Identifier: GPL-3.0-only
import test from "node:test";
import assert from "node:assert/strict";
import { createEmptyModel } from "./lib/bbmodel-engine.js";
import { buildShapeCubes, generateShape } from "./lib/shape-generator.js";

test("generates cylinder, octagon, ring, arch, cone, sphere, and torus", () => {
  const cyl = buildShapeCubes({ shape: "cylinder", radius: 6, height: 10, sides: 12 });
  assert.equal(cyl.cubeCount, undefined);
  assert.equal(cyl.cubes.length, 6);

  const hollowCyl = buildShapeCubes({ shape: "cylinder", radius: 6, height: 10, sides: 12, hollow: true, thickness: 1.5 });
  assert.equal(hollowCyl.cubes.length, 12);

  const oct = buildShapeCubes({ shape: "octagon", radius: 8, height: 4, sides: 20 });
  assert.equal(oct.sides, 8);
  assert.equal(oct.cubes.length, 4);

  const ring = buildShapeCubes({ shape: "ring", radius: 8, thickness: 2, height: 2, sides: 16 });
  assert.equal(ring.cubes.length, 16);

  const arch = buildShapeCubes({ shape: "arch", radius: 10, thickness: 2, height: 4, sides: 8, arcAngle: 180 });
  assert.equal(arch.cubes.length, 8);

  const cone = buildShapeCubes({ shape: "cone", radius: 6, topRadius: 1, height: 12, sides: 8, layers: 5 });
  assert.ok(cone.cubes.length > 0);

  const sphere = buildShapeCubes({ shape: "sphere", radius: 6, sides: 8, layers: 6, hollow: true, thickness: 1.5 });
  assert.ok(sphere.cubes.length > 0);

  const torus = buildShapeCubes({ shape: "torus", radius: 10, tubeRadius: 2, sides: 12 });
  assert.equal(torus.cubes.length, 12);
});

test("generateShape adds cubes into a dedicated outliner group", () => {
  const model = createEmptyModel({ name: "shape_test" });
  const res = generateShape(model, {
    shape: "torus",
    group: "my_donut",
    origin: [0, 4, 0],
    radius: 8,
    tubeRadius: 2,
    sides: 10,
  });

  assert.equal(res.group, "my_donut");
  assert.equal(res.cubeCount, 10);
  assert.equal(model.elements.length, 10);
  assert.equal(model.outliner.length, 1);
  assert.equal(model.outliner[0].name, "my_donut");
  assert.equal(model.outliner[0].children.length, 10);
});

test("validates centered default vs base-aligned (centered: false)", () => {
  const centeredCyl = buildShapeCubes({ shape: "cylinder", origin: [0, 10, 0], radius: 4, height: 8, sides: 8 });
  assert.equal(centeredCyl.cubes[0].from[1], 6);
  assert.equal(centeredCyl.cubes[0].to[1], 14);

  const baseCyl = buildShapeCubes({ shape: "cylinder", origin: [0, 10, 0], radius: 4, height: 8, sides: 8, centered: false });
  assert.equal(baseCyl.cubes[0].from[1], 10);
  assert.equal(baseCyl.cubes[0].to[1], 18);

  const centeredTorus = buildShapeCubes({ shape: "torus", origin: [0, 5, 0], radius: 8, tubeRadius: 2, sides: 8 });
  assert.equal(centeredTorus.cubes[0].from[1], 3);
  assert.equal(centeredTorus.cubes[0].to[1], 7);
});

test("validates invalid shape and axis inputs", () => {
  assert.throws(() => buildShapeCubes({ shape: "hypercube" }), /Unsupported shape/);
  assert.throws(() => buildShapeCubes({ shape: "cylinder", axis: "w" }), /Unsupported axis/);
  assert.throws(() => buildShapeCubes({ shape: "cylinder", radius: -1 }), /must be >=/);
});
