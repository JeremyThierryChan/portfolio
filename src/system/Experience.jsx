import { useEffect, useState } from 'react';
import World from './World.jsx';
import Identity from '../scenes/00-identity/Identity.jsx';
import Creation from '../scenes/01-creation/Creation.jsx';
import Visual from '../scenes/02-visual/Visual.jsx';
import Language from '../scenes/04-language/Language.jsx';
import Exploration from '../scenes/05-exploration/Exploration.jsx';
import Archive from '../scenes/06-archive/Archive.jsx';
import { STATIONS } from './stations.js';
import Proximity from './Proximity.jsx';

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

  /*
   * ?solo=05 renders ONLY that station.
   *
   * Added while chasing a bright patch at the bottom of station 05's frame: the marks projected
   * dead centre and were nearly invisible, so the patch was demonstrably something else, and
   * reasoning could not say which. Isolating one station at a time turns that into an
   * experiment. It also stays useful for working on a station without the others in the way.
   */
  const solo = typeof window !== 'undefined'
    ? new URLSearchParams(window.location.search).get('solo')
    : null;

  return (
    <World>
      {({ mood, reduced }) => (
        <>
          {(solo === null || solo === '00') && (
            <Proximity id="00" origin={originOf('00')}>
              <Identity mood={mood} reduced={reduced} />
            </Proximity>
          )}

          {(solo === null || solo === '01') && (
            <Proximity id="01" origin={originOf('01')}>
              <Creation mood={mood} reduced={reduced} />
            </Proximity>
          )}

          {(solo === null || solo === '04') && (
            <Proximity id="04" origin={originOf('04')}>
              <Language mood={mood} reduced={reduced} />
            </Proximity>
          )}

          {(solo === null || solo === '05') && (
            <Proximity id="05" origin={originOf('05')}>
              <Exploration mood={mood} reduced={reduced} />
            </Proximity>
          )}

          {(solo === null || solo === '06') && (
            <Proximity id="06" origin={originOf('06')}>
              <Archive mood={mood} />
            </Proximity>
          )}

          {showVisual && (solo === null || solo === '02') && (
            <Proximity id="02" origin={originOf('02')}>
              <Visual />
            </Proximity>
          )}
        </>
      )}
    </World>
  );
}
