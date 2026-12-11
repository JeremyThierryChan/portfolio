import assert from 'node:assert/strict';
import test from 'node:test';

import {
  STATIONS, progressOf, sampleRoute, stationAt,
} from '../src/system/stations.js';

/**
 * Why this file exists.
 *
 * The route used to be a Catmull-Rom sampled by ARC LENGTH, which happened to line up with the
 * station indices at two stations and would not have at three — the camera would arrive
 * somewhere other than the viewpoint while the HUD claimed the station's name. That is a bug
 * nobody sees in a screenshot and everybody feels as "slightly wrong".
 *
 * `sampleRoute` is a pure function, so the property can be asserted directly instead of
 * eyeballed in a browser: at the progress that belongs to a station, the camera is AT that
 * station's viewpoint, exactly.
 */

const EPSILON = 1e-9;

test('every station is reachable at an exact progress', () => {
  STATIONS.forEach((station, index) => {
    const progress = progressOf(index);
    assert.ok(progress >= 0 && progress <= 1, `station ${station.id} progress in range`);

    const { position } = sampleRoute(progress);
    for (let axis = 0; axis < 3; axis++) {
      assert.ok(
        Math.abs(position[axis] - station.view[axis]) < EPSILON,
        `station ${station.id} axis ${axis}: camera ${position[axis]} != view ${station.view[axis]}`,
      );
    }
  });
});

test('station progress is evenly spaced', () => {
  assert.equal(progressOf(0), 0);
  assert.equal(progressOf(STATIONS.length - 1), 1);
  if (STATIONS.length === 3) assert.equal(progressOf(1), 0.5);
});

test('the midpoint between two stations is lifted by the arc', () => {
  // Halfway through the FIRST segment the camera must be above the straight line between the
  // two viewpoints, which is the whole point of the arc: it clears station 00's core.
  const from = STATIONS[0];
  const to = STATIONS[1];
  const midway = (progressOf(0) + progressOf(1)) / 2;
  const { position } = sampleRoute(midway);
  const straightY = (from.view[1] + to.view[1]) / 2;

  assert.ok(position[1] > straightY, `arc should lift the camera (${position[1]} > ${straightY})`);
  assert.ok(Math.abs(position[1] - (straightY + from.arc)) < 1e-6, 'lift equals the segment arc');
});

test('the last station has no arc to give', () => {
  assert.equal(STATIONS.at(-1).arc, 0);
});

test('progress outside 0..1 is clamped, not extrapolated', () => {
  assert.deepEqual(sampleRoute(-5).position, sampleRoute(0).position);
  assert.deepEqual(sampleRoute(9).position, sampleRoute(1).position);
});

test('the label flips at the midpoint BETWEEN stations, for any station count', () => {
  /*
   * DERIVED, not hardcoded. The first version of this test spelled out 0.25 and 0.75 for a
   * three-station route; adding a fourth station silently turned it into a test of the old
   * layout. Boundaries are always (i + 0.5) / (n - 1), so they are computed here.
   */
  const n = STATIONS.length;
  assert.equal(stationAt(0).id, STATIONS[0].id);
  assert.equal(stationAt(1).id, STATIONS[n - 1].id);

  for (let i = 0; i < n - 1; i++) {
    const boundary = (i + 0.5) / (n - 1);
    assert.equal(stationAt(boundary - 0.01).id, STATIONS[i].id, `below boundary ${i}`);
    assert.equal(stationAt(boundary + 0.01).id, STATIONS[i + 1].id, `above boundary ${i}`);
  }
});

test('the aim point is interpolated too, so the camera turns rather than slides', () => {
  // The midpoint of the FIRST SEGMENT, derived. 0.25 was that midpoint only while the route had
  // three stations; hardcoding it here repeated the exact bug the code just had.
  const midway = (progressOf(0) + progressOf(1)) / 2;
  const { target } = sampleRoute(midway);
  const a = STATIONS[0].target;
  const b = STATIONS[1].target;

  for (let axis = 0; axis < 3; axis++) {
    assert.ok(
      Math.abs(target[axis] - (a[axis] + b[axis]) / 2) < 1e-6,
      `target axis ${axis} should sit midway between stations 0 and 1`,
    );
  }
});
