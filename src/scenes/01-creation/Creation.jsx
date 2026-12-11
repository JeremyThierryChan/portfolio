import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { projects } from '../../../legacy/src/content/projects.js';

/**
 * STATION 01 — Creation. The constellation.
 *
 * ONE MOTION LAW: the whole cluster turns slowly, and each block bobs on its own phase. Nothing
 * reacts to input here yet. The purpose is to make "twenty-five things" legible as a quantity
 * before a single title is read — the grid on the old site could show the same number and you
 * would still scroll past it.
 *
 * TIER IS DISTANCE. Featured projects sit in the inner shell, listed in the middle, archived on
 * the outer one. That is the entire information design of this station: no filters, no tabs,
 * just whether a thing is near you. It matches the data exactly (`tier` already exists), and it
 * is why the cluster reads as a ranked field rather than a pile.
 *
 * The camera sits 6.5 units back for a geometric reason, not an aesthetic one: at 4 units the
 * visible half-height is ~1.5 and the outer shell is at 2.8, so a third of the work would be
 * off-screen at the station dedicated to showing the work.
 */

/** Shell radii per tier. */
/*
 * Radii are chosen against the camera, not in the abstract.
 *
 * The camera stands 9.5 units back with a 42° field of view, so the visible half-height there is
 * about 3.65. A 2.1 outer radius fills roughly 58% of it — enough to read as a constellation,
 * with background at the edges so it still reads as an object in space. The first attempt used
 * 2.75 from 6.5 units, which overflowed the frame vertically; the measurement caught it as a
 * centre/border contrast of 4.1, and "content everywhere" is indistinguishable from "no subject"
 * to any framing check.
 */
const SHELL = { featured: [0.45, 0.9], listed: [1.0, 1.5], archived: [1.65, 2.1] };
/*
 * Sizes are tuned by measurement, not by eye — there is no eye here.
 *
 * At 0.3/0.22/0.15 from 9.5 units, the harness reported 0.20% of the frame lit, against 4.6%
 * for the identity ring and 3.3% for the image corridor: the constellation was there, centred,
 * and effectively invisible. Blocks are ~1.7x these and the camera is closer.
 */
const SIZE = { featured: 0.5, listed: 0.38, archived: 0.26 };

function makeRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/**
 * Even points on a sphere (Fibonacci), one per project, radius picked by tier.
 *
 * Fibonacci rather than random angles because random angles clump: three projects would land on
 * top of each other and the inner shell — the six that matter most — would look sparse while
 * the outer one looked crowded.
 */
const BLOCKS = (() => {
  const rand = makeRandom(2718281828);
  const total = projects.length;
  const golden = Math.PI * (3 - Math.sqrt(5));

  return projects.map((project, index) => {
    const tier = SHELL[project.tier] ? project.tier : 'archived';
    const [min, max] = SHELL[tier];
    const radius = min + rand() * (max - min);

    const y = 1 - (index / Math.max(1, total - 1)) * 2;
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * index;

    return {
      id: project.id,
      tier,
      position: [Math.cos(theta) * ring * radius, y * radius, Math.sin(theta) * ring * radius],
      size: SIZE[tier] * (0.85 + rand() * 0.3),
      phase: rand() * Math.PI * 2,
      spin: (rand() - 0.5) * 0.4,
    };
  });
})();

export default function Creation({ mood, reduced }) {
  const cluster = useRef(null);
  const { camera } = useThree();


  const capture = useMemo(() => new URLSearchParams(window.location.search).has('capture'), []);

  useFrame((state, delta) => {
    /*
     * Capture-only diagnostic, updated every frame.
     *
     * Sampling it once after a delay reported the camera MID-FLIGHT and made a framing problem
     * look like a lighting problem. The harness reads this after everything has settled, so it
     * has to reflect the settled state.
     */
    if (capture && cluster.current) {
      const world = cluster.current.getWorldPosition(new THREE.Vector3());
      const ndc = world.clone().project(camera);
      window.__sceneStats = {
        ...(window.__sceneStats ?? {}),
        '01': {
          blocks: BLOCKS.length,
          camera: [camera.position.x, camera.position.y, camera.position.z].map((n) => Math.round(n * 100) / 100),
          centreNdc: [ndc.x, ndc.y, ndc.z].map((n) => Math.round(n * 1000) / 1000),
          centreOnScreen: Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1 && ndc.z < 1,
        },
      };
    }

    if (reduced || !cluster.current) return;
    const dt = Math.min(delta, 0.05);
    cluster.current.rotation.y += dt * 0.06;
    // A shallow tilt that itself oscillates, so the shell never presents the same silhouette
    // twice — the cheapest way to make a static arrangement feel like an object in space.
    cluster.current.rotation.x = Math.sin(state.clock.elapsedTime * 0.08) * 0.12;
  });

  /*
   * Emissive carries most of the visible colour, and metalness is LOW on purpose.
   *
   * The first version used metalness 0.7 with no environment map, which is the classic three.js
   * way to render nothing: a metal surface has no diffuse response, so with a single point
   * light and a near-black background the blocks came out as silhouettes. Measured contrast at
   * the station was 4.1 — the harness failed it, which is the entire reason the harness exists.
   */
  // Archived blocks need SOME glow too: with none, they rendered as near-black on near-black
  // and contributed nothing to the frame despite being a third of the collection.
  const strength = { featured: 1.0, listed: 0.65, archived: 0.4 };

  return (
    <group ref={cluster}>
      {BLOCKS.map((block) => (
        <mesh key={block.id} position={block.position} rotation={[block.phase, block.spin, 0]}>
          <boxGeometry args={[block.size, block.size, block.size]} />
          <meshStandardMaterial
            color={block.tier === 'archived' ? mood.accent2 : mood.accent}
            emissive={block.tier === 'archived' ? mood.background : mood.accent}
            emissiveIntensity={strength[block.tier]}
            roughness={0.55}
            metalness={0.15}
            transparent={block.tier === 'archived'}
            opacity={block.tier === 'archived' ? 0.7 : 1}
          />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Exported for the harness: how many blocks a station is supposed to draw.
 *
 * The visual check asserts the count reached the scene, because a constellation that quietly
 * rendered eleven of twenty-five would still produce a busy, convincing frame.
 */
export const CREATION_BLOCK_COUNT = BLOCKS.length;
