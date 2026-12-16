import { test } from "node:test";
import assert from "node:assert/strict";
import {
  at,
  circularDistance,
  shortestAngle,
  TOTAL,
  uOf,
  wrap,
} from "../../src/cinematic/timeline.ts";

test("reading holds preserve the frame while scroll continues", () => {
  assert.equal(TOTAL, 506);
  for (const [frame, pause] of [
    [120, 14],
    [264, 14],
    [408, 70],
  ]) {
    const start = uOf(frame);
    assert.equal(at(start).frame, frame);
    for (const fraction of [0.1, 0.5, 1]) {
      const state = at(start + pause * fraction);
      assert.equal(state.frame, frame);
      assert.equal(state.hold, frame);
      assert.ok(Math.abs(state.progress - fraction) < 1e-10);
    }
  }
  assert.equal(at(127).frame, 120);
  assert.equal(at(285).frame, 264);
  assert.equal(at(-100).frame, 0);
  assert.equal(at(900).frame, 408);
});
test("scroll/frame conversion remains reversible at every non-hold frame", () => {
  for (let frame = 0; frame <= 408; frame++)
    assert.equal(at(uOf(frame)).frame, frame);
});
test("rotation crosses the seam without a jump and returns by the short route", () => {
  assert.equal(wrap(-1, 142), 141);
  assert.equal(wrap(143, 142), 1);
  assert.equal(circularDistance(141, 0, 142), 1);
  assert.equal(shortestAngle(141, 142), -1);
  assert.equal(shortestAngle(1, 142), 1);
});
