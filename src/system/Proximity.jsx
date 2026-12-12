import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';

/**
 * Draw a station only while the camera is near it.
 *
 * WHY THIS IS NOT OPTIONAL. Every station was mounted all the time, which produced a bug that
 * took an isolation experiment to find: station 02's photographs drift along z, and any
 * photograph passing the DEPTH PLANE of a different station's camera projects to the extreme
 * edge and smears across the frame. At station 05 that looked like a bright patch in the bottom
 * corner, and moving station 05 sideways made it worse rather than better — because the problem
 * was never lateral distance, it was depth overlap.
 *
 * Culling by distance fixes the class of bug rather than the instance: a station whose content
 * the camera is not near is not drawn, so it cannot bleed into another station's frame.
 *
 * Two deliberate choices:
 *
 *   - `visible = false` rather than unmounting. Unmounting would free GPU memory but would also
 *     tear down and rebuild a station's textures every time the visitor scrolls past it. Hiding
 *     a subtree skips its draw calls, which is where the cost is.
 *   - the test runs in useFrame against the live camera, not in React state. A distance that
 *     updates sixty times a second has no business re-rendering a component tree.
 */
/*
 * 20, not 28.
 *
 * The radius started at 28 to be safe, and the first six-station measurement showed the cost:
 * station 01's viewpoint is 21.2 units from station 02's, so the whole image corridor — 32
 * textures — was mounted while the visitor was looking at the constellation, and the frame rate
 * at that station fell from 60 to 36.9. Twenty units keeps a station mounted only while its
 * content can plausibly be seen (fog ends at 16) without carrying a neighbour's textures.
 */
const PROXIMITY_RADIUS = 20;

export default function Proximity({ origin, radius = PROXIMITY_RADIUS, children, id }) {
  const group = useRef(null);
  const { camera } = useThree();
  const capture = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).has('capture');

  useFrame(() => {
    if (!group.current) return;
    const dx = camera.position.x - origin[0];
    const dy = camera.position.y - origin[1];
    const dz = camera.position.z - origin[2];
    group.current.visible = Math.sqrt(dx * dx + dy * dy + dz * dz) < radius;

    // Capture-only: which stations are actually being drawn. A frame-rate problem is almost
    // always "one more station is mounted than you think", and this is the only way to see it.
    if (capture && id) {
      window.__mounted = { ...(window.__mounted ?? {}), [id]: group.current.visible };
    }
  });

  return (
    <group ref={group} position={origin}>
      {children}
    </group>
  );
}
