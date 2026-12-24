// SPDX-License-Identifier: GPL-3.0-only
import test from "node:test";
import assert from "node:assert/strict";
import {
  createEmptyModel,
  addCubes,
  addMesh,
  editElement,
  deleteElements,
  transformElements,
  inspectModel,
} from "./lib/bbmodel-engine.js";

test("inspectModel detailed returns world-space bbox and respects filter/includeVertices", () => {
  const m = createEmptyModel({ name: "inspect_test" });
  addCubes(m, [{ name: "box1", from: [0, 0, 0], to: [4, 2, 6], group: "frame" }]);
  addMesh(m, {
    name: "wedge1",
    group: "frame",
    origin: [10, 0, 0],
    vertices: { v0: [0, 0, 0], v1: [2, 0, 0], v2: [0, 3, 0] },
    faces: { f0: { vertices: ["v0", "v1", "v2"], uv: { v0: [0, 0], v1: [2, 0], v2: [0, 3] }, texture: 0 } },
  });

  const det = inspectModel(m, { detailed: true });
  assert.equal(det.elements.length, 2);
  assert.deepEqual(det.elements[0].bbox.min, [0, 0, 0]);
  assert.deepEqual(det.elements[0].bbox.max, [4, 2, 6]);
  assert.equal(det.elements[0].group, "frame");
  assert.deepEqual(det.elements[1].bbox.min, [10, 0, 0]);
  assert.deepEqual(det.elements[1].bbox.max, [12, 3, 0]);

  const filtered = inspectModel(m, { filter: "wedge", includeVertices: true });
  assert.equal(filtered.elements.length, 1);
  assert.equal(filtered.elements[0].name, "wedge1");
  assert.ok(filtered.elements[0].vertices.v2);
});

test("editElement updates cubes and meshes in-place and prunes orphan mesh vertices", () => {
  const m = createEmptyModel({ name: "edit_test" });
  addCubes(m, [{ name: "c1", from: [0, 0, 0], to: [2, 2, 2] }]);
  editElement(m, { name: "c1", newName: "c1_resized", from: [1, 1, 1], to: [5, 4, 3], rotation: [0, 30, 0] });
  assert.equal(m.elements[0].name, "c1_resized");
  assert.deepEqual(m.elements[0].to, [5, 4, 3]);
  assert.deepEqual(m.elements[0].rotation, [0, 30, 0]);

  addMesh(m, {
    name: "m1",
    origin: [0, 0, 0],
    vertices: { v0: [0, 0, 0], v1: [2, 0, 0], v2: [0, 2, 0], v3: [9, 9, 9] },
    faces: {
      f0: { vertices: ["v0", "v1", "v2"], uv: {}, texture: 0 },
      f1: { vertices: ["v0", "v1", "v3"], uv: {}, texture: 0 },
    },
  });
  const res = editElement(m, { name: "m1", vertices: { v2: [0, 5, 0] }, removeFaces: ["f1"] });
  assert.equal(res.faceCount, 1);
  assert.equal(res.vertexCount, 3);
  assert.deepEqual(m.elements[1].vertices.v2, [0, 5, 0]);
  assert.equal("v3" in m.elements[1].vertices, false);
});

test("transformElements supports scale, rotate, and mirrorX on both cubes and meshes", () => {
  const m = createEmptyModel({ name: "transform_test" });
  addCubes(m, [{ name: "c1", from: [0, 0, 0], to: [2, 2, 2], origin: [0, 0, 0] }]);
  addMesh(m, {
    name: "m1",
    origin: [2, 0, 0],
    vertices: { v0: [1, 0, 0], v1: [2, 2, 0], v2: [0, 2, 0] },
    faces: { f0: { vertices: ["v0", "v1", "v2"], uv: {}, texture: 0 } },
  });

  transformElements(m, { names: ["c1"], scale: [2, 3, 1], rotate: [10, 20, 0], pivot: [0, 0, 0] });
  assert.deepEqual(m.elements[0].to, [4, 6, 2]);
  assert.deepEqual(m.elements[0].rotation, [10, 20, 0]);

  transformElements(m, { names: ["m1"], mirrorX: true, scale: 2, rotate: [0, 0, 15], duplicate: true });
  assert.equal(m.elements.length, 3);
  const copy = m.elements[2];
  assert.equal(copy.name, "m1_mirrored");
  assert.deepEqual(copy.vertices.v0, [-2, 0, 0]);
  assert.deepEqual(copy.rotation, [0, 0, 15]);
});

test("deleteElements removes individual elements and entire groups cleanly", () => {
  const m = createEmptyModel({ name: "delete_test" });
  addCubes(m, [
    { name: "keep", from: [0, 0, 0], to: [1, 1, 1] },
    { name: "drop1", from: [2, 0, 0], to: [3, 1, 1], group: "trash_grp" },
    { name: "drop2", from: [4, 0, 0], to: [5, 1, 1], group: "trash_grp" },
  ]);
  const r = deleteElements(m, { names: ["trash_grp"] });
  assert.equal(r.deletedElements, 2);
  assert.equal(m.elements.length, 1);
  assert.equal(m.elements[0].name, "keep");
  assert.equal(m.outliner.length, 1);
});
