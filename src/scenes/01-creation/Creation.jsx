import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { BLOCKS, STRENGTH } from './blocks.js';

/**
 * STATION 01 — Creation. The constellation.
 *
 * ONE MOTION LAW: the whole cluster turns slowly. That is the whole animation. The purpose is to
 * make "twenty-five things" legible as a quantity before a single title is read — the grid on the
 * old site could show the same number and you would still scroll past it.
 *
 * TIER IS DISTANCE. Featured projects sit in the inner shell, listed in the middle, archived on
 * the outer one. That is the entire information design of this station: no filters, no tabs,
 * just whether a thing is near you. It matches the data exactly (`tier` already exists), and it
 * is why the cluster reads as a ranked field rather than a pile.
 *
 * ELASTIC ON ARRIVAL. Once the visitor reaches this station, the blocks are handed to a physics
 * world they can push (see CreationPhysics). Until then the static cluster is used, because the
 * engine is a WASM payload and nobody should download it to look at the entry station.
 */

const CreationPhysics = lazy(() => import('./CreationPhysics.jsx'));

/** The blocks themselves, shared by both renderings so they cannot drift apart. */
function Blocks({ mood, onSelect, selected }) {
  return BLOCKS.map((block) => (
    <mesh
      key={block.id}
      position={block.position}
      rotation={[block.phase, block.spin, 0]}
      onPointerDown={(event) => { event.stopPropagation(); onSelect(block.id); }}
      onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { document.body.style.cursor = ''; }}
    >
      <boxGeometry args={[block.size, block.size, block.size]} />
      <meshStandardMaterial
        color={block.tier === 'archived' ? mood.accent2 : mood.accent}
        emissive={block.tier === 'archived' ? mood.background : mood.accent}
        emissiveIntensity={STRENGTH[block.tier] * (selected === block.id ? 1.9 : 1)}
        roughness={0.55}
        metalness={0.15}
        transparent={block.tier === 'archived'}
        opacity={block.tier === 'archived' ? 0.7 : 1}
      />
    </mesh>
  ));
}

export default function Creation({ mood, reduced }) {
  const cluster = useRef(null);
  const { camera } = useThree();
  const capture = useMemo(() => new URLSearchParams(window.location.search).has('capture'), []);
  const [elastic, setElastic] = useState(false);

  /*
   * Which block is being inspected. The selection lives here rather than in the inspector so
   * that the scene and the panel cannot disagree: one state, two renderers.
   */
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    const clear = () => setSelected(null);
    window.addEventListener('station:clear', clear);
    return () => window.removeEventListener('station:clear', clear);
  }, []);

  const select = (id) => {
    setSelected(id);
    window.dispatchEvent(new CustomEvent('station:inspect', { detail: { id } }));
  };

  /*
   * Hand over to physics when the visitor arrives, not on mount.
   *
   * Station 01 is close enough to station 00 to be mounted on the first frame, so mounting is the
   * wrong trigger — it would pull the physics chunk into the initial load. Arriving is the right
   * one: by then the visitor is looking at the thing they are about to push.
   */
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => { if (root.dataset.station === '01') setElastic(true); };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['data-station'] });
    return () => observer.disconnect();
  }, []);

  /*
   * Fetch the physics chunk on the first scroll, without mounting it.
   *
   * Mounting on arrival was the right idea and the wrong moment: the download began while the
   * visitor was already looking at the station, so the frame loop stalled exactly when the
   * constellation appeared. Prefetching on the first scroll keeps the engine off the entry
   * screen — nothing is fetched until the visitor moves — and has it ready before they arrive.
   */
  useEffect(() => {
    const prefetch = () => {
      import('./CreationPhysics.jsx').catch(() => {});
      window.removeEventListener('scroll', prefetch);
    };
    window.addEventListener('scroll', prefetch, { once: true, passive: true });
    return () => window.removeEventListener('scroll', prefetch);
  }, []);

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
          elastic: false,
          camera: [camera.position.x, camera.position.y, camera.position.z]
            .map((n) => Math.round(n * 100) / 100),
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

  const staticCluster = (
    <group ref={cluster}>
      <Blocks mood={mood} onSelect={select} selected={selected} />
    </group>
  );

  if (!elastic) return staticCluster;

  return (
    <Suspense fallback={staticCluster}>
      <CreationPhysics mood={mood} reduced={reduced} selected={selected} onSelect={select} />
    </Suspense>
  );
}

/**
 * Exported for the harness: how many blocks a station is supposed to draw.
 *
 * The visual check asserts the count reached the scene, because a constellation that quietly
 * rendered eleven of twenty-five would still produce a busy, convincing frame.
 */
export const CREATION_BLOCK_COUNT = BLOCKS.length;
