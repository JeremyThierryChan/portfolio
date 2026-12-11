/**
 * The spatial layout of the universe, and the arithmetic that turns scroll into travel.
 *
 * THE MODEL. A station is a place with three coordinates attached to it:
 *
 *   view    where the camera sits when the station is being looked at
 *   target  what the camera aims at from there
 *   origin  where the station's own content lives in world space
 *
 * `origin` and `view` are usually NOT the same point: you stand back from what you are looking
 * at. Keeping them separate is what lets a station be re-staged — move its content without
 * moving the viewpoint, or vice versa.
 *
 * WHY SEGMENTS AND NOT A SINGLE CURVE. The first version ran a Catmull-Rom through all the
 * camera positions and mapped scroll to ARC LENGTH. That worked with two stations, where the
 * curve's midpoint and the parameterisation's midpoint coincide by symmetry — and breaks at
 * three, because arc length and station index stop agreeing, so the camera arrives somewhere
 * other than the station's viewpoint while the HUD says "station 01". The bug would have been
 * invisible until a third station existed, which is exactly when it did.
 *
 * So progress is segment-based: station i sits at exactly i / (stations - 1). Inside a segment,
 * position and target are linearly interpolated and a vertical arc is added, because a straight
 * line would pass THROUGH station 00's solid core instead of clearing it. The arc height is
 * per-segment data (`arc`) for that reason.
 *
 * This trades a curvy spine for an exact one. Exact wins: a visitor should arrive where the
 * label says, and the arc provides the curvature that actually matters.
 */

const copy = (a) => [a[0], a[1], a[2]];

export const STATIONS = [
  {
    id: '00',
    label: 'Identity',
    view: [0, 0, 4],
    target: [0, 0, 0],
    origin: [0, 0, 0],
    /*
     * Arc for the segment LEAVING this station. 2.4 clears station 00's core (radius 0.62 at
     * the origin) and its outer lattice (radius 1.7) with room to spare: the camera rises over
     * the ring rather than through it.
     */
    arc: 2.4,
  },
  {
    id: '01',
    label: 'Creation',
    /*
     * 6.5 units back, not 4. The outer shell of project blocks sits at radius 2.75, and at four
     * units the visible half-height is about 1.5 — a third of the work would be off-screen at
     * the one station whose job is to show the work.
     */
    view: [6, 1.2, -3],
    target: [6, 1.2, -11],
    origin: [6, 1.2, -11],
    arc: 1.2,
  },
  {
    id: '02',
    label: 'Visual',
    view: [3.6, 0, -21.4],
    target: [3.6, 0, -28],
    origin: [3.6, 0, -24],
    /*
     * 3.0, not 1.4. The route leaves station 02 across the mouth of its corridor, whose images
     * reach y 1.95; anything shallower clips through them on the way out.
     */
    arc: 3,
  },
  {
    id: '04',
    label: 'Language',
    /*
     * Far to one side on purpose. Station 02's corridor spans world z -26..-58, and a station
     * whose camera sits inside that span gets the corridor drawn obliquely across its frame.
     * At x -30 the distance to station 02's origin is 34 units — beyond the 28-unit proximity
     * radius — so the corridor is not mounted at all here.
     */
    view: [-30, 2, -30],
    target: [-30, 2, -38],
    origin: [-30, 2, -34],
    arc: 1.8,
  },
  {
    id: '05',
    label: 'Exploration',
    /*
     * x = -26, and this number is the result of an isolation experiment rather than an estimate.
     *
     * Station 02's corridor occupies world x 0.75..6.45 across z -26..-58. The previous
     * placement at (-10, 4, -44) sat INSIDE that z range: the corridor's photographs drift along
     * z, and any photograph passing the camera's own depth plane projects to the extreme edge and
     * smears across the frame. With every station mounted, station 05 showed a bright patch at
     * the bottom-right that was in fact a photograph from station 02.
     *
     * ?solo=02 reproduced it exactly and ?solo=05 was nearly black, which named the culprit.
     * Moving 32 units to the side puts the corridor outside this camera's frustum at every
     * depth, so the overlap cannot happen regardless of drift.
     */
    view: [-26, 4, -42.5],
    target: [-26, 4, -56],
    origin: [-26, 4, -48],
    arc: 1.2,
  },
  {
    id: '06',
    label: 'Archive',
    /*
     * The only station not on the line the others trace: further out, on the far side, because
     * an archive should take some travelling to reach. Its subject is the previous version of
     * the whole site, so it sits furthest from the entry.
     */
    view: [0, 3, -70],
    target: [0, 3, -78],
    origin: [0, 3, -76],
    /* Last station: no segment leaves it. */
    arc: 0,
  },
];

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, t) => a + (b - a) * t;

/** The progress at which station `index` is reached, exactly. */
export function progressOf(index) {
  return STATIONS.length === 1 ? 0 : index / (STATIONS.length - 1);
}

/**
 * Camera position and aim for a progress in 0..1.
 *
 * Returns plain arrays rather than THREE.Vector3 so this module stays testable in Node without
 * a renderer — the rig copies them into vectors once per frame.
 */
export function sampleRoute(progress) {
  const p = clamp01(progress);
  const count = STATIONS.length;
  if (count === 1) return { position: copy(STATIONS[0].view), target: copy(STATIONS[0].target) };

  const scaled = p * (count - 1);
  const index = Math.min(Math.floor(scaled), count - 2);
  const u = scaled - index;

  const from = STATIONS[index];
  const to = STATIONS[index + 1];

  return {
    position: [
      lerp(from.view[0], to.view[0], u),
      lerp(from.view[1], to.view[1], u) + Math.sin(Math.PI * u) * (from.arc ?? 0),
      lerp(from.view[2], to.view[2], u),
    ],
    target: [
      lerp(from.target[0], to.target[0], u),
      lerp(from.target[1], to.target[1], u),
      lerp(from.target[2], to.target[2], u),
    ],
  };
}

/** The station a progress belongs to: the nearest, which with even spacing is the nearest index. */
export function stationAt(progress) {
  const count = STATIONS.length;
  const index = Math.min(count - 1, Math.max(0, Math.round(clamp01(progress) * (count - 1))));
  return STATIONS[index];
}
