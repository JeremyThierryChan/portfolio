import World from './World.jsx';
import Identity from '../scenes/00-identity/Identity.jsx';

/**
 * The main experience.
 *
 * Deliberately thin: the shell lives in World, and each station owns its own geometry and its
 * own motion law. When the camera rig lands, this file gains the scroll-to-station mapping and
 * nothing else — the stations themselves stay untouched, which is the point of building them
 * in isolation first.
 */
export default function Experience() {
  return (
    <World>
      {({ mood, reduced }) => <Identity mood={mood} reduced={reduced} />}
    </World>
  );
}
