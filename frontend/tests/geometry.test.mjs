import { test } from "node:test";
import assert from "node:assert/strict";
import { boundary, coordinates, measure } from "../lib/geometry.mjs";

test("Parse signed latitude and longitude and reject malformed positions", () => {
  assert.deepEqual(coordinates(" -3.2, 74 "), [-3.2, 74]);
  for (const s of ["91,0", "53,181", "90", "3 4 5", "NaN,74", "1,", "abc"])
    assert.throws(() => coordinates(s));
});
test("A closed GeoJSON ring uses longitude first and measures the same in reverse", () => {
  const points = [
    [33.68, 73.02],
    [33.69, 73.02],
    [33.69, 73.03],
    [33.68, 73.03],
  ];
  const { geometry, hectares } = boundary(points);
  assert.equal(geometry.coordinates[0].length, 5);
  assert.deepEqual(geometry.coordinates[0][4], [73.02, 33.68]);
  assert.ok(hectares > 102 && hectares < 104);
  assert.ok(Math.abs(boundary(points.reverse()).hectares - hectares) < 1e-6);
  assert.equal(measure(100, "km²"), "1 km²");
  assert.equal(measure(1, "acres"), "2.47105 acres");
});
test("Reject ambiguous polygons", () => {
  assert.equal(boundary([[0, 0]]), null);
  assert.throws(
    () =>
      boundary([
        [0, 0],
        [1, 1],
        [1, 0],
        [0, 1],
      ]),
    /crosses/,
  );
  assert.throws(
    () =>
      boundary([
        [0, 0],
        [0, 0],
        [0, 1],
      ]),
    /duplicate/,
  );
  assert.throws(
    () =>
      boundary([
        [0, 179],
        [0, -179],
        [1, 179],
      ]),
    /date line/,
  );
});
