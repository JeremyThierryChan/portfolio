/**
 * The spatial layout of the universe.
 *
 * Two things live here, and they are deliberately separate:
 *
 *   PATH     the camera's route through the world, as control points of a Catmull-Rom curve.
 *   STATIONS where the destinations are along that route, as `at` in 0..1.
 *
 * Keeping them apart matters because the route will need shape that no station occupies — the
 * camera has to climb OVER station 00 rather than fly through it. Station 00's core is a solid
 * octahedron at the origin; a straight line from its viewing position to station 02's would
 * pass through that core and the visitor would watch the inside of a mesh. The middle control
 * point is there for that reason alone.
 *
 * Only two stations exist so far. The shape is already the shape seven will use: add a station
 * with an `at`, and add route control points if it needs to be approached from an angle.
 */

export const PATH = {
  /** Camera positions, in order. The curve passes through every one of them. */
  position: [
    [0, 0, 4], // 00 — in front of the ring
    [1.2, 2.6, -8], // climb over the ring instead of through it
    [3.6, 0, -21.4], // 02 — at the mouth of the image corridor
  ],
  /** What the camera looks at, matched index-for-index with `position`. */
  target: [
    [0, 0, 0],
    [1.6, 1.4, -12],
    [3.6, 0, -28],
  ],
};

export const STATIONS = [
  {
    id: '00',
    label: 'Identity',
    at: 0,
    /** Where the station's own content sits in world space. */
    origin: [0, 0, 0],
  },
  {
    id: '02',
    label: 'Visual',
    at: 1,
    origin: [3.6, 0, -24],
  },
];

/** The station whose view the camera is closest to, for the HUD and the content switch. */
export function stationAt(progress) {
  let best = STATIONS[0];
  let bestDistance = Infinity;
  for (const station of STATIONS) {
    const distance = Math.abs(progress - station.at);
    if (distance < bestDistance) { best = station; bestDistance = distance; }
  }
  return best;
}
