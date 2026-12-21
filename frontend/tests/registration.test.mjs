import assert from "node:assert/strict";
import test from "node:test";
import { grid, overlap, frame, full } from "../lib/registration.mjs";

test("unequal screenshots fit a common grid without upscaling", () => {
  const first = frame({ naturalWidth: 1920, naturalHeight: 1080 }, full);
  const second = frame({ naturalWidth: 1366, naturalHeight: 768 }, full);
  assert.deepEqual(grid([first, second]), [1366, 768]);
  assert.deepEqual(grid([first, first]), [1600, 900]);
  assert.equal(
    frame({ naturalWidth: 1920, naturalHeight: 1080 }, { ...full, top: 10 }).y,
    108,
  );
});

test("shared crop excludes translated and translucent borders", () => {
  const data = new Uint8Array(8 * 6 * 4);
  for (let i = 0; i < 48; i++)
    data[i * 4 + 3] = i % 8 < 2 ? 0 : i % 8 === 2 ? 254 : 255;
  assert.deepEqual(overlap(8, 6, data), { x: 3, y: 0, w: 5, h: 6 });
  data.fill(255);
  assert.deepEqual(overlap(8, 6, data), { x: 0, y: 0, w: 8, h: 6 });
  assert.equal(overlap(8, 6, data.fill(0)).w, 0);
});
