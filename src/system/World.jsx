import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import * as THREE from 'three';
import { deviceProfile } from './quality.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MOODS, moodForDate } from './palette.js';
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

/**
 * Adaptive pixel ratio.
 *
 * drei's monitor samples frame times and reports which way things are going; this only decides
 * what to do about it, inside the device's bounds. Small factors on purpose — a visible jump in
 * sharpness is worse than a frame or two of cost, and the monitor already averages.
 */
function AdaptiveDpr({ bounds }) {
  const setDpr = useThree((state) => state.setDpr);
  const gl = useThree((state) => state.gl);
  const applied = useRef(null);
  const [floor, ceiling] = bounds;

  /*
   * GUARDED, and the guard is the point.
   *
   * The first version called setDpr on every hint. Changing the pixel ratio resizes the drawing
   * buffer, so doing it repeatedly is far more expensive than the pixels it saves: measured
   * under SwiftShader the whole site fell from 60 fps to 4-14 fps and never recovered, because
   * each resize made the next sample worse, which triggered another decline.
   *
   * Now a step is only taken when it moves the ratio by at least 0.15, so the system settles
   * after a couple of adjustments instead of thrashing.
   */
  const step = (factor) => {
    const current = applied.current ?? gl.getPixelRatio();
    const next = Math.min(ceiling, Math.max(floor, current * factor));
    if (Math.abs(next - current) < 0.15) return;
    applied.current = next;
    setDpr(next);
  };

  return (
    <PerformanceMonitor
      ms={600}
      bounds={() => [45, 58]}
      onDecline={() => step(0.82)}
      onIncline={() => step(1.12)}
    />
  );
}

/** Capture-only: what size the renderer believes it is. */
function RendererProbe({ capture }) {
  const gl = useThree((state) => state.gl);
  const camera = useThree((state) => state.camera);
  useFrame(() => {
    if (!capture) return;
    const rect = gl.domElement.getBoundingClientRect();
    window.__renderer = {
      buffer: [gl.domElement.width, gl.domElement.height],
      css: [Math.round(rect.width), Math.round(rect.height)],
      size: gl.getSize(new THREE.Vector2()).toArray(),
      viewport: gl.getViewport(new THREE.Vector4()).toArray(),
      aspect: Math.round(camera.aspect * 1000) / 1000,
    };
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
  /*
   * Measurement mode.
   *
   * WebGL clears the drawing buffer after each frame unless `preserveDrawingBuffer` is set,
   * so reading the canvas from outside a frame — which is what a test harness does — returns
   * transparent black and is indistinguishable from a broken scene. On only for ?capture=1,
   * so no real visitor pays for it.
   *
   * Declared BEFORE the mood, because the mood reads it. Putting it after produced a temporal
   * dead zone error on every page load — "Cannot access 'h' before initialization" — which took
   * the whole site down rather than just the palette override.
   */
  const capture = useMemo(() => new URLSearchParams(window.location.search).has('capture'), []);
  const profile = useMemo(() => deviceProfile(), []);

  /*
   * The palette follows the visitor's clock — except during capture, where ?mood= pins it.
   * Without that, two screenshots hours apart measure different colours and no before/after
   * comparison means anything. The override only exists under ?capture=1, so no visitor can
   * ever see a mood that is not their own.
   */
  const mood = useMemo(() => {
    if (capture) {
      const forced = new URLSearchParams(window.location.search).get('mood');
      if (forced && MOODS[forced]) return MOODS[forced];
    }
    return moodForDate();
  }, [capture]);

  const reduced = useMemo(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    [],
  );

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
        /*
         * Bounds come from the device profile, not from a constant: a phone at 2x is four times
         * the fill cost of 1x for detail it cannot resolve at that size. The monitor below moves
         * the ratio inside these bounds as frame time dictates.
         */
        dpr={profile.dpr}
        camera={camera}
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: capture,
        }}
      >
        <AdaptiveDpr bounds={profile.dpr} />
        <RendererProbe capture={capture} />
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
