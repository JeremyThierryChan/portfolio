import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { photos } from '../../../legacy/src/content/photos.js';
import { deviceProfile } from '../../system/quality.js';

/**
 * STATION 02 — Visual. The image field.
 *
 * ONE MOTION LAW: the whole field drifts away from the camera, and each photograph wraps to
 * the front when it passes the far edge. That is the entire concept of the station — not a
 * slideshow, not a grid with a 3D tilt, but a continuous corridor of images you are moving
 * through. Fog does the culling and the depth cue at once.
 *
 * Existing data, not new content: the 32 photographs already carry capture settings extracted
 * from EXIF. Nothing here re-authorises them; the field only decides where they sit.
 *
 * Deliberately NOT implemented yet: clicking a photograph opens its spec panel. That is DOM
 * work and belongs to the integration step, not to the scene preview. The preview exists to
 * answer one question — does depth make these photographs better than the grid does?
 */

const BASE = import.meta.env.BASE_URL;

/** Deterministic noise, so the arrangement is stable across reloads and screenshots. */
function makeRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/** Where each photograph sits. Built once, at module scope, from stable data. */
const LAYOUT = (() => {
  const rand = makeRandom(1123581321);
  return photos.map((photo, index) => {
    const aspect = photo.width / photo.height;
    const height = 0.95 + rand() * 0.5;
    // Alternating sides with jitter: a perfectly symmetric corridor reads as a tunnel
    // graphic; the irregularity is what makes it read as a place.
    const side = index % 2 === 0 ? -1 : 1;
    return {
      id: photo.id,
      url: `${BASE}${photo.thumb}`,
      title: photo.i18n?.en?.title ?? photo.id,
      width: height * aspect,
      height,
      x: side * (1.35 + rand() * 1.5),
      y: (rand() - 0.5) * 2.4,
      z: -2.2 - index * 0.95,
      tiltY: -side * (0.18 + rand() * 0.22),
      tiltZ: (rand() - 0.5) * 0.14,
      /** Slow individual phase so the field never looks like one rigid slab moving. */
      phase: rand() * Math.PI * 2,
      speed: 0.55 + rand() * 0.35,
    };
  });
})();

/*
 * Test seam.
 *
 * Pixel statistics can prove "the frame is not flat", but not "the photographs arrived" — a
 * corridor that failed to load 31 of 32 textures would still light up plenty of pixels. This
 * counter is exposed ONLY when ?capture=1 is present, so the ship build carries no debug
 * global, and the harness can assert the real number.
 */
let loadedPhotos = 0;
function reportScene() {
  if (typeof window === 'undefined') return;
  if (!new URLSearchParams(window.location.search).has('capture')) return;
  window.__sceneStats = { station: '02', declared: LAYOUT.length, loaded: loadedPhotos };
}

/** How far ahead of the camera a wrapped photograph reappears. */
const FAR = -34;
const NEAR = 3.2;

function Photograph({ item }) {
  const texture = useTexture(item.url);
  const mesh = useRef(null);

  // useTexture suspends, so reaching this effect means the image really decoded.
  useEffect(() => {
    loadedPhotos += 1;
    reportScene();
    return () => { loadedPhotos -= 1; };
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    if (!mesh.current) return;

    // Drift away from the camera, then wrap. Wrapping is hidden by fog, which is why the
    // fog range and FAR are chosen together rather than independently.
    mesh.current.position.z -= dt * item.speed;
    if (mesh.current.position.z < FAR) {
      mesh.current.position.z = NEAR;
    }

    // A breath in the vertical axis, so the field has life at rest without any input.
    mesh.current.position.y = item.y + Math.sin(state.clock.elapsedTime * 0.32 + item.phase) * 0.09;
  });

  return (
    <mesh ref={mesh} position={[item.x, item.y, item.z]} rotation={[0, item.tiltY, item.tiltZ]}>
      <planeGeometry args={[item.width, item.height]} />
      {/* Basic material on purpose: photographs must not be re-lit. Fog still applies, so
          distance is communicated by atmosphere rather than by darkening the image. */}
      <meshBasicMaterial map={texture} transparent opacity={0.96} toneMapped={false} />
    </mesh>
  );
}

export default function Visual() {
  // Rendered once; the list never changes at runtime.
  const items = useMemo(() => LAYOUT, []);
  const profile = useMemo(() => deviceProfile(), []);
  const [count, setCount] = useState(() => Math.min(profile.photoInitial, items.length));

  /*
   * Stagger the texture uploads.
   *
   * All 32 arriving at once produced a p95 frame time of 66 ms on a phone viewport — four
   * dropped frames in a row, which reads as a stutter exactly when the station appears. The
   * first batch fills the corridor near end; the rest follow a batch at a time, spreading the
   * upload cost over about a second.
   */
  useEffect(() => {
    if (count >= items.length) return undefined;
    const timer = setTimeout(
      () => setCount((current) => Math.min(items.length, current + profile.photoBatch)),
      profile.photoDelay,
    );
    return () => clearTimeout(timer);
  }, [count, items.length, profile]);

  return (
    <group>
      {/*
        One Suspense boundary PER photograph, not one around the group.
        useTexture suspends, and a single shared boundary would fall back to null for the whole
        corridor every time another photograph started loading — unmounting, and then
        re-uploading, everything already on screen.
      */}
      {items.slice(0, count).map((item) => (
        <Suspense key={item.id} fallback={null}>
          <Photograph item={item} />
        </Suspense>
      ))}
    </group>
  );
}
