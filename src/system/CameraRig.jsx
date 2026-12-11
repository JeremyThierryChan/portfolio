import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { PATH, stationAt } from './stations.js';

/**
 * The camera rig: scroll is travel.
 *
 * This is the load-bearing idea of the whole site. There are no page transitions here — the
 * visitor moves through one continuous space, and scrolling is the throttle. Everything else
 * (stations mounting, the HUD, the archive) hangs off this one mapping.
 *
 * THREE THINGS IT DOES, each for a reason:
 *
 *   1. Follows a Catmull-Rom curve through PATH.position, aiming at PATH.target. A curve rather
 *      than a straight dolly because station 00 has a solid core at the origin and the route
 *      has to clear it.
 *   2. Eases toward the scroll-derived progress instead of tracking it exactly. Raw scroll
 *      position is jumpy on a trackpad and instant on a scrollbar drag; the ease is what turns
 *      a jump into a movement.
 *   3. Publishes the current station on <html data-station>. The DOM layer (labels, which
 *      text is visible) is driven from that attribute rather than from React state, so the
 *      per-frame camera loop never re-renders the tree.
 *
 * Pointer lean is applied HERE rather than in a second component: two things writing
 * camera.position in the same frame is a race, and the loser is whichever ran first.
 */
export default function CameraRig({ reduced }) {
  const { camera } = useThree();

  const path = useMemo(
    () => new THREE.CatmullRomCurve3(PATH.position.map((p) => new THREE.Vector3(...p))),
    [],
  );
  const aims = useMemo(
    () => new THREE.CatmullRomCurve3(PATH.target.map((p) => new THREE.Vector3(...p))),
    [],
  );

  const progress = useRef(0);
  const point = useMemo(() => new THREE.Vector3(), []);
  const aim = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, delta) => {
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    const raw = scrollable > 0 ? THREE.MathUtils.clamp(window.scrollY / scrollable, 0, 1) : 0;

    const dt = Math.min(delta, 0.05);
    // Reduced motion still travels — it just does not ease, so the position matches input
    // exactly and nothing keeps moving after the visitor stops.
    progress.current = reduced
      ? raw
      : progress.current + (raw - progress.current) * Math.min(1, dt * 5);

    const p = progress.current;
    path.getPointAt(p, point);
    aims.getPointAt(p, aim);

    if (!reduced) {
      // A lean, not a look-around: the envelope is small so it cannot fight the route.
      point.x += state.pointer.x * 0.28;
      point.y += state.pointer.y * 0.16;
    }

    camera.position.copy(point);
    camera.lookAt(aim);

    const station = stationAt(p);
    const root = document.documentElement;
    if (root.dataset.station !== station.id) {
      root.dataset.station = station.id;
      root.dataset.stationLabel = station.label;
    }
  });

  return null;
}
