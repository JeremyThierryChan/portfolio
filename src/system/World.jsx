import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { moodForDate } from './palette.js';
import CameraRig from './CameraRig.jsx';

/**
 * The world shell: capability detection, one canvas, palette, fog, lights, pointer lean.
 *
 * Extracted from Experience so that every station can be mounted on its own at /scene/:id
 * with exactly the same shell. A scene previewed in a different shell than it ships in is
 * not a preview — it is a second implementation waiting to diverge.
 *
 * THE FALLBACK CONTRACT. The page's real content is server-rendered by Astro. This component
 * only ADDS depth: it sets <html data-render="3d"> once a context exists, and that attribute
 * is what lets the stylesheet hand over from the static layout to the HUD layout. If WebGL is
 * unavailable it sets "fallback" and nothing is hidden. There is no loading screen because
 * there is never nothing to read.
 */

function supportsWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext
      && (canvas.getContext('webgl2') || canvas.getContext('webgl')),
    );
  } catch {
    return false;
  }
}

/**
 * Camera that leans with the pointer, within a small envelope.
 *
 * The limit matters: unbounded pointer-driven camera motion is the quickest way to make a
 * visitor seasick, and it will fight the scroll-driven rig once that exists. This is a lean.
 */
function PointerRig({ reduced, base }) {
  const { camera } = useThree();
  // A plain object in a ref: the lean is per-frame state, and putting it in useState would
  // re-render the tree sixty times a second.
  const target = useRef({ x: 0, y: 0 });

  useFrame((state, delta) => {
    if (reduced) return;
    const dt = Math.min(delta, 0.05);
    target.current.x += (state.pointer.x * 0.45 - target.current.x) * Math.min(1, dt * 2.4);
    target.current.y += (state.pointer.y * 0.28 - target.current.y) * Math.min(1, dt * 2.4);
    camera.position.x = base[0] + target.current.x;
    camera.position.y = base[1] + target.current.y;
    camera.lookAt(0, 0, 0);
  });

  return null;
}

/** A single moving light so metal surfaces respond to the pointer. */
function PointerLight({ mood }) {
  const light = useRef(null);
  useFrame((state) => {
    if (!light.current) return;
    light.current.position.set(state.pointer.x * 4, state.pointer.y * 3 + 1.2, 3);
  });
  return (
    <pointLight
      ref={light}
      position={[0, 1.2, 3]}
      intensity={22}
      color={mood.accent2}
      distance={12}
    />
  );
}

export default function World({
  children,
  camera = { position: [0, 0, 4.0], fov: 42, near: 0.1, far: 60 },
  fog = [6, 16],
  /*
   * `rig` defaults ON: the real experience is travelled, not looked at. A station preview
   * passes rig={false} to get the old pointer-lean-only camera, because a preview that
   * hijacks the visitor's scroll is not a preview of a station — it is a preview of the route.
   */
  rig = true,
}) {
  const [mode, setMode] = useState('pending');

  // Read once at mount: the mood is a property of when the visit started. Re-evaluating it
  // every frame would restyle the world mid-scroll at 07:00 and 12:00.
  const mood = useMemo(() => moodForDate(), []);
  const reduced = useMemo(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    [],
  );

  /*
   * Measurement mode.
   *
   * WebGL clears the drawing buffer after each frame unless `preserveDrawingBuffer` is set,
   * so reading the canvas from outside a frame — which is what a test harness does — returns
   * transparent black and is indistinguishable from a broken scene. On only for ?capture=1,
   * so no real visitor pays for it.
   */
  const capture = useMemo(() => new URLSearchParams(window.location.search).has('capture'), []);

  useEffect(() => {
    setMode(supportsWebGL() ? '3d' : 'fallback');
  }, []);

  useEffect(() => {
    if (mode === 'pending') return;
    document.documentElement.dataset.render = mode;
  }, [mode]);

  if (mode !== '3d') return null;

  const base = [camera.position[0], camera.position[1]];

  return (
    <div className="world" aria-hidden="true">
      <Canvas
        dpr={[1, 2]}
        camera={camera}
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: capture,
        }}
      >
        <color attach="background" args={[mood.background]} />
        {/* Fog is the depth cue that makes seven stations feel like one space. */}
        <fog attach="fog" args={[mood.background, fog[0], fog[1]]} />
        <ambientLight intensity={0.55} />
        <PointerLight mood={mood} />
        {rig ? <CameraRig reduced={reduced} /> : <PointerRig reduced={reduced} base={base} />}
        {typeof children === 'function' ? children({ mood, reduced }) : children}
      </Canvas>
    </div>
  );
}
