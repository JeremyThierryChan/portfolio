import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * STATION 06 — Archive. The old version, kept as an object rather than a link.
 *
 * MOTION LAW: none. This station does not move. Every other station has a reason to be alive;
 * this one's subject is something that has stopped. The stillness is the design, and it is the
 * only station where a completely static frame is the correct answer.
 *
 * The fragments are the OLD SITE'S OWN COLOURS — the three style identities it shipped with.
 * That is not a decoration budget: it is the archive saying what it is made of, which is why
 * those hexes are hardcoded here instead of read from the new palette.
 *
 * TWO WAYS IN, on purpose. The monolith itself is clickable (raycast), which is what the brief
 * asks for; a real <a> also lives in the page HUD, because a canvas raycast is invisible to
 * keyboards and screen readers. A 3D-only entrance would make the archive unreachable for some
 * visitors, and "unreachable archive" defeats the point of archiving.
 */

/** The archived site's palette: its three style identities, light and dark. */
const REMNANTS = [
  '#111113', '#f2f2f0', '#151517', '#ffffff',
  '#0d1219', '#e3e6eb', '#11151d', '#fffcf5',
  '#23201b', '#f2ece0', '#232019', '#9a5b2b',
];

/*
 * Where the archive link goes. This site is now the archive, so "Archive" hands the visitor to
 * the version that is live at the site root — the previous version, still at its own address.
 */
const ARCHIVE_URL = import.meta.env.BASE_URL.replace(/archive\/$/, '');

function makeRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/** Twelve shards of the previous site, orbiting a monolith that never turns. */
const SHARDS = (() => {
  const rand = makeRandom(3141592653);
  return REMNANTS.map((colour, index) => {
    const angle = (index / REMNANTS.length) * Math.PI * 2 + rand() * 0.4;
    const radius = 2.1 + rand() * 1.4;
    return {
      colour,
      position: [Math.cos(angle) * radius, (rand() - 0.5) * 3.4, Math.sin(angle) * radius],
      rotation: [rand() * Math.PI, rand() * Math.PI, rand() * Math.PI],
      size: 0.16 + rand() * 0.26,
    };
  });
})();

export default function Archive({ mood }) {
  const { camera } = useThree();
  const capture = useMemo(() => new URLSearchParams(window.location.search).has('capture'), []);
  const monolith = useRef(null);

  const open = () => {
    // A full navigation, not a client route: the archive is a separate application with its own
    // bundle and its own hash router. It is deliberately not part of this app's router.
    window.location.href = ARCHIVE_URL;
  };

  useFrame(() => {
    if (!capture || !monolith.current) return;
    const world = monolith.current.getWorldPosition(new THREE.Vector3());
    const ndc = world.clone().project(camera);
    window.__sceneStats = {
      ...(window.__sceneStats ?? {}),
      '06': {
        shards: SHARDS.length,
        camera: [camera.position.x, camera.position.y, camera.position.z]
          .map((n) => Math.round(n * 100) / 100),
        centreNdc: [ndc.x, ndc.y, ndc.z].map((n) => Math.round(n * 1000) / 1000),
        centreOnScreen: Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1 && ndc.z < 1,
      },
    };
  });

  return (
    <group>
      {/* The monolith. Clickable, and deliberately the largest target in the station. */}
      <mesh
        ref={monolith}
        onClick={open}
        onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
        onPointerOut={() => { document.body.style.cursor = ''; }}
      >
        <boxGeometry args={[0.95, 3.6, 0.95]} />
        <meshStandardMaterial
          color={mood.background}
          emissive={mood.accent2}
          emissiveIntensity={0.18}
          roughness={0.4}
          metalness={0.25}
        />
      </mesh>

      {/* A hairline frame, so the monolith reads as an artefact and not as a missing texture. */}
      <lineSegments>
        <edgesGeometry args={[new THREE.BoxGeometry(0.95, 3.6, 0.95)]} />
        <lineBasicMaterial color={mood.accent} transparent opacity={0.7} />
      </lineSegments>

      {SHARDS.map((shard, index) => (
        <mesh key={index} position={shard.position} rotation={shard.rotation}>
          <boxGeometry args={[shard.size, shard.size * 1.6, shard.size * 0.2]} />
          {/* Basic material: these are swatches of a past design, not surfaces to be lit. */}
          <meshBasicMaterial color={shard.colour} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

export { ARCHIVE_URL };
