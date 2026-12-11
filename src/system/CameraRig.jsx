import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { sampleRoute, stationAt } from './stations.js';

/**
 * The camera rig: scroll is travel.
 *
 * This is the load-bearing idea of the whole site. There are no page transitions here — the
 * visitor moves through one continuous space, and scrolling is the throttle. Everything else
 * (stations mounting, the HUD, the archive) hangs off this one mapping.
 *
 * THREE THINGS IT DOES, each for a reason:
 *
 *   1. Samples the route for the current progress (see stations.js — segment-based, so arrival
 *      at a station is exact rather than dependent on arc length).
 *   2. Eases toward the scroll-derived progress instead of tracking it exactly. Raw scroll is
 *      jumpy on a trackpad and instant on a scrollbar drag; the ease is what turns a jump into
 *      a movement.
 *   3. Publishes the current station on <html data-station>. The DOM layer reacts to that
 *      attribute through CSS, so the per-frame camera loop never re-renders the tree.
 *
 * Pointer lean is applied HERE rather than in a second component: two things writing
 * camera.position in the same frame is a race, and the loser is whichever ran first.
 */
export default function CameraRig({ reduced }) {
  const { camera } = useThree();
  const progress = useRef(0);
  const previous = useRef(0);
  const writtenTravel = useRef(-1);

  useFrame((state, delta) => {
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    const raw = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;

    const dt = Math.min(delta, 0.05);
    // Reduced motion still travels — it just matches input exactly, so nothing keeps moving
    // after the visitor stops.
    progress.current = reduced
      ? raw
      : progress.current + (raw - progress.current) * Math.min(1, dt * 5);

    const { position, target } = sampleRoute(progress.current);

    if (!reduced) {
      // A lean, not a look-around: the envelope is small so it cannot fight the route.
      position[0] += state.pointer.x * 0.28;
      position[1] += state.pointer.y * 0.16;
    }

    camera.position.set(position[0], position[1], position[2]);
    camera.lookAt(target[0], target[1], target[2]);

    const root = document.documentElement;

    /*
     * Publish travel speed as a CSS variable.
     *
     * This is the shared signal for anything that should react to MOVEMENT rather than to
     * position: the transition veil, the progress rail's glow. It goes out as a custom property
     * instead of React state for the same reason data-station does — a value that changes sixty
     * times a second must not re-render a tree.
     *
     * The write is throttled, and that is deliberate: setting a custom property invalidates
     * style for the subtree, so writing every frame would make the DOM layer pay for the
     * renderer's cadence.
     */
    const speed = Math.min(1, (Math.abs(progress.current - previous.current) / Math.max(dt, 1e-4)) * 0.6);
    previous.current = progress.current;
    if (Math.abs(speed - writtenTravel.current) > 0.03) {
      writtenTravel.current = speed;
      root.style.setProperty('--travel', speed.toFixed(3));
    }

    const station = stationAt(progress.current);
    if (root.dataset.station !== station.id) {
      root.dataset.station = station.id;
    }
  });

  return null;
}
