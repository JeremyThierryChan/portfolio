import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import Identity from '../scenes/00-identity/Identity.jsx';
import { moodForDate } from './palette.js';

/**
 * The world shell: one canvas, for the whole site.
 *
 * WHY ONE CANVAS AND NOT ONE PER SECTION. Seven canvases means seven WebGL contexts, seven
 * asset graphs and a hard context limit on mobile. One context also makes the central idea
 * possible — the stations share a space, so a transition is camera movement rather than a
 * crossfade between two separate worlds.
 *
 * THE FALLBACK IS NOT AN AFTERTHOUGHT. `index.astro` server-renders the real content, so the
 * page is complete and readable before (or without) WebGL. This component only ADDS depth:
 * it marks <html data-render="3d"> once a context exists, and that attribute is what hides
 * the static layer. If WebGL is missing, nothing is hidden and nothing is broken.
 */

/** Cheap, synchronous capability probe. Some in-app browsers (and old iOS) have no WebGL. */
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
 * The limit matters: unbounded pointer-driven camera motion is the fastest way to make a
 * visitor seasick, and it fights the scroll-driven rig that will own this camera later.
 * This is a lean, not a look-around.
 */
function PointerRig({ reduced }) {
  const { camera } = useThree();
  const target = useRef({ x: 0, y: 0 });

  useFrame((state, delta) => {
    if (reduced) return;
    const dt = Math.min(delta, 0.05);
    target.current.x += (state.pointer.x * 0.45 - target.current.x) * Math.min(1, dt * 2.4);
    target.current.y += (state.pointer.y * 0.28 - target.current.y) * Math.min(1, dt * 2.4);
    camera.position.x = target.current.x;
    camera.position.y = target.current.y;
    camera.lookAt(0, 0, 0);
  });

  return null;
}

/** A single moving light so the metal core has a specular response to the pointer. */
function PointerLight({ mood }) {
  const light = useRef(null);
  useFrame((state) => {
    if (!light.current) return;
    light.current.position.set(state.pointer.x * 4, state.pointer.y * 3 + 1.2, 3);
  });
  return <pointLight ref={light} position={[0, 1.2, 3]} intensity={22} color={mood.accent2} distance={12} />;
}

export default function Experience() {
  const [mode, setMode] = useState('pending');

  // Read once, at mount: the mood is a property of when the visit started. Re-evaluating it
  // every frame would restyle the world mid-scroll at 07:00 and 12:00.
  const mood = useMemo(() => moodForDate(), []);
  const reduced = useMemo(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    [],
  );

  /*
   * Screenshot and measurement mode.
   *
   * WebGL clears the drawing buffer after each frame unless `preserveDrawingBuffer` is set,
   * so reading the canvas from outside a frame — which is exactly what a test harness does —
   * returns transparent black and looks identical to a broken scene. Turning it on only when
   * the page is loaded with ?capture=1 keeps the cost off every real visit while letting the
   * harness see actual pixels.
   */
  const capture = useMemo(
    () => new URLSearchParams(window.location.search).has('capture'),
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

  return (
    <div className="world" aria-hidden="true">
      <Canvas
        // The ceiling is capped at 2: beyond that the cost is invisible on a retina display
        // and the frame budget is better spent on the scenes.
        dpr={[1, 2]}
        camera={{ position: [0, 0, 4.0], fov: 42, near: 0.1, far: 40 }}
        gl={{ antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: capture }}
      >
        <color attach="background" args={[mood.background]} />
        {/* Fog is the depth cue that makes seven stations feel like one space rather than
            seven cards. It starts far enough out that station 00 stays crisp. */}
        <fog attach="fog" args={[mood.background, 6, 16]} />
        <ambientLight intensity={0.55} />
        <PointerLight mood={mood} />
        <PointerRig reduced={reduced} />
        <Identity mood={mood} reduced={reduced} />
      </Canvas>
    </div>
  );
}
