import assert from "node:assert/strict";
import { test } from "node:test";
import { geometryProblem } from "../src/pages/geofence-geometry.js";

test("circle geometry follows the geofence coordinate and radius limits", () => {
  assert.equal(geometryProblem({ type: "circle", center: [24.86, 67.01], radius: 10 }), "");
  assert.equal(geometryProblem({ type: "circle", center: [90.1, 0], radius: 10 }).includes("center"), true);
  assert.equal(geometryProblem({ type: "circle", center: [24.86, 67.01], radius: 9 }).includes("Radius"), true);
  assert.equal(geometryProblem({ type: "circle", center: [24.86, 67.01], radius: 10.5 }).includes("integer"), true);
});

test("polygon validation rejects insufficient, repeated, collinear, and crossing vertices", () => {
  assert.match(geometryProblem({ type: "polygon", vertices: [[24, 67], [25, 68]] }), /at least 3/);
  assert.match(geometryProblem({ type: "polygon", vertices: [[24, 67], [24, 67], [25, 68]] }), /distinct/);
  assert.match(geometryProblem({ type: "polygon", vertices: [[24, 67], [25, 68], [26, 69]] }), /collinear/);
  assert.match(geometryProblem({ type: "polygon", vertices: [[0, 0], [1, 1], [0, 1], [1, 0]] }), /cross/);
});

test("polygon validation accepts valid geometry and enforces the supported vertex cap", () => {
  assert.equal(geometryProblem({ type: "polygon", vertices: [[24, 67], [24, 68], [25, 68], [25, 67]] }), "");
  assert.match(geometryProblem({ type: "polygon", vertices: Array.from({ length: 101 }, (_, index) =>
    [index % 80, index]) }), /no more than 100/);
});
