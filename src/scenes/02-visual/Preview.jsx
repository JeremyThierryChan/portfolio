import World from '../../system/World.jsx';
import Visual from './Visual.jsx';

/**
 * Station 02 mounted on its own, at /scene/02.
 *
 * Same shell as the real site, different camera. Previewing in a different shell than it
 * ships in would make the preview worthless — the point is to validate the actual thing.
 *
 * The camera sits just outside the corridor's entrance and the fog is tied to that distance:
 * near photographs stay crisp, far ones dissolve, and the wrap point sits beyond the fog's
 * far plane so a wrapping photograph is never seen teleporting.
 */
export default function VisualPreview() {
  return (
    <World
      camera={{ position: [0, 0, 2.6], fov: 55, near: 0.1, far: 80 }}
      fog={[7, 24]}
      rig={false}
    >
      <Visual />
    </World>
  );
}
