import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { profile } from '../../../legacy/src/content/profile.js';

/**
 * STATION 04 — Language. Four membranes you pass through.
 *
 * ONE MOTION LAW: the four sheets breathe apart and together along the axis of travel. That is
 * the whole animation. Its purpose is to make "four languages" a spatial fact — you cross
 * between them — instead of a dropdown in a corner. The copy that names them lives in the DOM
 * overlay, because text rendered into WebGL is blurry at any resolution that matters.
 *
 * WHY SHEETS AND NOT ORBITING WORDS: floating letterforms are the obvious move and they read as
 * decoration. Sheets read as layers of a medium, which is closer to what switching language
 * actually feels like — the same content, at a different depth.
 */

/** The languages are data, from the same content layer the rest of the site uses. */
const LANGUAGES = ['Chinese', 'English', 'French', 'German'];

const SHEETS = LANGUAGES.map((language, index) => ({
  language,
  /** Each sheet sits further along the route, so travelling crosses them in order. */
  z: -1.2 - index * 1.6,
  phase: index * 1.3,
  tilt: (index % 2 === 0 ? 1 : -1) * 0.07,
}));

export default function Language({ mood, reduced }) {
  const sheets = useRef([]);
  const { camera } = useThree();
  const capture = useMemo(() => new URLSearchParams(window.location.search).has('capture'), []);

  // Tints derived from the palette, so the station belongs to the same world as the others.
  const tints = useMemo(() => [
    new THREE.Color(mood.accent),
    new THREE.Color(mood.accent2),
    new THREE.Color(mood.ink),
    new THREE.Color(mood.accent).lerp(new THREE.Color(mood.accent2), 0.5),
  ], [mood]);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;

    sheets.current.forEach((sheet, index) => {
      if (!sheet) return;
      if (!reduced) {
        // Breathing: the gaps between sheets open and close by a quarter of a unit. Slow enough
        // to read as depth rather than as motion.
        sheet.position.z = SHEETS[index].z + Math.sin(t * 0.32 + SHEETS[index].phase) * 0.25;
      }
    });

    if (!capture || !sheets.current[0]) return;
    const world = sheets.current[0].getWorldPosition(new THREE.Vector3());
    const ndc = world.clone().project(camera);
    window.__sceneStats = {
      ...(window.__sceneStats ?? {}),
      '04': {
        sheets: SHEETS.length,
        camera: [camera.position.x, camera.position.y, camera.position.z]
          .map((n) => Math.round(n * 100) / 100),
        centreNdc: [ndc.x, ndc.y, ndc.z].map((n) => Math.round(n * 1000) / 1000),
        centreOnScreen: Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1 && ndc.z < 1,
      },
    };
  });

  return (
    <group>
      {SHEETS.map((sheet, index) => (
        <group
          key={sheet.language}
          ref={(node) => { sheets.current[index] = node; }}
          position={[0, 0, sheet.z]}
          rotation={[0, sheet.tilt, sheet.tilt * 0.6]}
        >
          <mesh>
            <planeGeometry args={[4.6, 2.8]} />
            {/*
              Transparent and non-writing: four overlapping sheets must never fight over the
              depth buffer, or they flicker against each other as the camera drifts.
            */}
            <meshBasicMaterial
              color={tints[index]}
              transparent
              opacity={0.09}
              depthWrite={false}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>

          {/* The edge is what makes a 9%-opacity sheet legible as an object in space. */}
          <lineSegments>
            <edgesGeometry args={[new THREE.PlaneGeometry(4.6, 2.8)]} />
            <lineBasicMaterial
              color={tints[index]}
              transparent
              opacity={0.5}
              depthWrite={false}
              toneMapped={false}
            />
          </lineSegments>
        </group>
      ))}
    </group>
  );
}

/**
 * What the station names, for the DOM overlay. Exported rather than duplicated so the sheets and
 * the caption cannot disagree about how many languages there are.
 */
export const LANGUAGE_COUNT = SHEETS.length;

/** Kept out of render: the content layer is the source of truth for the summary line. */
export const LANGUAGE_LINE = profile.positioning.i18n.en.languages;
