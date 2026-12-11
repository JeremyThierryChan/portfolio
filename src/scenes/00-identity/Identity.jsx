import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * STATION 00 — Identity. The gate.
 *
 * ONE MOTION LAW: the structure's rotation is driven by scroll velocity. At rest it drifts
 * almost imperceptibly; the moment a visitor scrolls, it accelerates. That is the whole
 * interaction idea of the site in miniature — moving is how you make the world respond — and
 * it is why this station is built first: if it does not read as "alive", nothing after it
 * will.
 *
 * Nothing here claims to be a real object. It is a diagram of a person: an outer lattice
 * (the shell people meet), an inner core (the thing itself), and a scatter of points around
 * it (the work). The colours come from the palette module, so the same geometry reads as
 * morning, noon or night depending on when it is opened.
 */
export default function Identity({ mood, reduced }) {
  const outer = useRef(null);
  const inner = useRef(null);
  const points = useRef(null);

  // Scroll velocity is smoothed, never applied raw: a trackpad flick would otherwise snap
  // the structure, and the point of the law is momentum, not reflex.
  const velocity = useRef(0);
  const lastScroll = useRef(0);

  /** Deterministic scatter — a seeded generator, so the points do not reshuffle per mount. */
  const positions = (() => {
    let seed = 20260322;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const count = 700;
    const array = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      // A thin spherical shell rather than a filled ball: a ball reads as fog, a shell reads
      // as orbit.
      const r = 2.2 + rand() * 1.6;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      array[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      array[i * 3 + 1] = r * Math.cos(phi);
      array[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    return array;
  })();

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);

    if (!reduced) {
      const y = window.scrollY || 0;
      const target = THREE.MathUtils.clamp((y - lastScroll.current) * 0.002, -0.9, 0.9);
      lastScroll.current = y;
      velocity.current += (target - velocity.current) * Math.min(1, dt * 5);

      if (outer.current) {
        outer.current.rotation.y += dt * (0.08 + velocity.current);
        outer.current.rotation.x = Math.sin(state.clock.elapsedTime * 0.14) * 0.1;
      }
      if (inner.current) {
        inner.current.rotation.y -= dt * (0.05 + velocity.current * 0.5);
        inner.current.rotation.z += dt * 0.03;
      }
      if (points.current) points.current.rotation.y += dt * 0.02;
    }
  });

  return (
    <group>
      {/* Outer lattice: the shell. Wireframe on purpose — a solid shell would hide the core. */}
      <mesh ref={outer}>
        <icosahedronGeometry args={[1.7, 1]} />
        <meshBasicMaterial color={mood.accent} wireframe transparent opacity={0.55} />
      </mesh>

      {/* Inner core: the thing itself. Opaque enough to occlude the far side of the lattice,
          which is what gives the shape depth instead of reading as flat line art. */}
      <mesh ref={inner}>
        <octahedronGeometry args={[0.62, 0]} />
        <meshStandardMaterial
          color={mood.ink}
          roughness={0.35}
          metalness={0.6}
          flatShading
        />
      </mesh>

      <points ref={points}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={positions.length / 3}
            array={positions}
            itemSize={3}
          />
        </bufferGeometry>
        <pointsMaterial size={0.018} color={mood.accent2} transparent opacity={0.75} sizeAttenuation />
      </points>
    </group>
  );
}
