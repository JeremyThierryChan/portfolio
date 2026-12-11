import { useEffect, useState } from 'react';
import World from './World.jsx';
import Identity from '../scenes/00-identity/Identity.jsx';
import Creation from '../scenes/01-creation/Creation.jsx';
import Visual from '../scenes/02-visual/Visual.jsx';
import { STATIONS } from './stations.js';

/**
 * The main experience: the two finished stations, placed at their origins on the route.
 *
 * The camera does the travelling (CameraRig); stations are just contents at coordinates. That
 * separation is why adding station 01 or 05 later means adding a `<group>` and an entry in
 * stations.js, not touching the rig.
 */

const originOf = (id) => STATIONS.find((station) => station.id === id)?.origin ?? [0, 0, 0];

/**
 * Station 02 holds 32 photographs — 2.4 MB of texture that a visitor who lands and leaves
 * would download for nothing. Mount it on first scroll intent, or after eight seconds for
 * someone who reads before moving, so the corridor is always ready before it is reachable
 * without being paid for by bounces.
 */
function useDeferredVisual() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (ready) return undefined;
    const trigger = () => setReady(true);
    const timer = setTimeout(trigger, 8000);
    window.addEventListener('scroll', trigger, { passive: true, once: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('scroll', trigger);
    };
  }, [ready]);

  return ready;
}

export default function Experience() {
  const showVisual = useDeferredVisual();

  return (
    <World>
      {({ mood, reduced }) => (
        <>
          <group position={originOf('00')}>
            <Identity mood={mood} reduced={reduced} />
          </group>

          <group position={originOf('01')}>
            <Creation mood={mood} reduced={reduced} />
          </group>

          {showVisual && (
            <group position={originOf('02')}>
              <Visual />
            </group>
          )}
        </>
      )}
    </World>
  );
}
