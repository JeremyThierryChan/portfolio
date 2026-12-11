import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { timeline } from '../../../legacy/src/content/timeline.js';

/**
 * STATION 05 — Exploration. The record, as a helix you look down.
 *
 * ONE MOTION LAW: the helix turns slowly about its own axis. Nothing else moves. That reads as
 * a spring receding into fog rather than as a timeline you scroll — which is the point: fifty
 * entries in a list is a database, fifty marks on a spiral is a life you can see the shape of.
 *
 * WHY INSTANCING. Fifty marks is where naive rendering starts to hurt, and this station exists
 * partly to find that out early. One InstancedMesh is one draw call regardless of count; the
 * per-entry work happens once, in a layout effect, not per frame.
 *
 * COLOUR IS INFORMATION, NOT DECORATION. Marks take their colour from `category` — career,
 * education, personal, hobby — so the density of one kind of life is visible without a legend.
 * 34 of these 50 are career, and that is a true and slightly uncomfortable thing for the
 * picture to say.
 */

const COUNT = timeline.length;


/*
 * Geometry chosen against the camera, then corrected by measurement.
 *
 * The first pass (radii 0.7-2.4, length 16, camera 8 units from the near end) put the entire
 * helix inside the middle eighth of the frame: the probe said all fifty marks were on screen and
 * dead centre, while the frame measured 0.39% lit — visible in the data, effectively invisible
 * on screen. Radii and the camera distance are now solved together so the near ring sits at
 * about 0.6 of the half-height.
 */
const TURNS = 3;
const LENGTH = 12;
const RADIUS_NEAR = 1.2;
const RADIUS_FAR = 3.0;

/** Size by category: career reads as the spine of the thing. */
const SCALE = { career: 1, education: 0.9, personal: 0.75, hobby: 0.6 };

/** Where each mark sits on the helix. Newest nearest the camera, oldest lost in fog. */
const MARKS = timeline.map((entry, index) => {
  const t = COUNT === 1 ? 0 : index / (COUNT - 1);
  const angle = t * TURNS * Math.PI * 2;
  const radius = RADIUS_NEAR + (RADIUS_FAR - RADIUS_NEAR) * t;
  return {
    id: entry.id,
    category: entry.category,
    position: [Math.cos(angle) * radius, Math.sin(angle) * radius, -t * LENGTH],
    scale: SCALE[entry.category] ?? 0.7,
    rotation: angle,
  };
});

export default function Exploration({ mood, reduced }) {
  const coil = useRef(null);
  const mesh = useRef(null);
  const { camera } = useThree();
  const capture = useMemo(() => new URLSearchParams(window.location.search).has('capture'), []);

  const colours = useMemo(() => ({
    career: new THREE.Color(mood.accent),
    education: new THREE.Color(mood.accent2),
    personal: new THREE.Color(mood.ink),
    hobby: new THREE.Color(mood.accent2),
  }), [mood]);

  /*
   * Write the instance matrices once — and again only if the palette changes, because the
   * colours are baked into a per-instance attribute. InstancedMesh has no per-instance
   * material, so the colour has to be data.
   */
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const dummy = new THREE.Object3D();
    MARKS.forEach((mark, index) => {
      dummy.position.set(mark.position[0], mark.position[1], mark.position[2]);
      dummy.rotation.set(0, 0, mark.rotation);
      dummy.scale.setScalar(mark.scale);
      dummy.updateMatrix();
      mesh.current.setMatrixAt(index, dummy.matrix);
      mesh.current.setColorAt(index, colours[mark.category] ?? colours.personal);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  }, [colours]);

  useFrame((state, delta) => {
    if (capture && mesh.current && coil.current) {
      /*
       * Project every mark and average it. This separates two failures that look identical in a
       * lit-pixel statistic: "the marks are off to one side" and "something ELSE is lighting up
       * the frame". If marksNdc is centred while the frame's lit centroid is not, the marks are
       * not what the camera is seeing.
       */
      const point = new THREE.Vector3();
      let sx = 0; let sy = 0; let onScreen = 0;
      for (const mark of MARKS) {
        point.set(mark.position[0], mark.position[1], mark.position[2]);
        coil.current.localToWorld(point);
        point.project(camera);
        if (Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && point.z < 1) {
          sx += point.x; sy += point.y; onScreen++;
        }
      }

      window.__sceneStats = {
        ...(window.__sceneStats ?? {}),
        '05': {
          marks: COUNT,
          drawn: mesh.current.count,
          camera: [camera.position.x, camera.position.y, camera.position.z]
            .map((n) => Math.round(n * 100) / 100),
          marksOnScreen: onScreen,
          marksNdc: onScreen
            ? [Math.round((sx / onScreen) * 1000) / 1000, Math.round((sy / onScreen) * 1000) / 1000]
            : null,
        },
      };
    }

    if (reduced || !coil.current) return;
    coil.current.rotation.z += Math.min(delta, 0.05) * 0.045;
  });

  return (
    <group ref={coil}>
      {/*
        * The line matters as much as the marks: fifty dots alone read as dust. The spine says
        * "this is one continuous record that spirals", which is the station's entire idea.
        */}
      <Line
        points={MARKS.map((mark) => mark.position)}
        color={mood.accent2}
        lineWidth={1.4}
        transparent
        opacity={0.55}
      />

      <instancedMesh ref={mesh} args={[undefined, undefined, COUNT]}>
        {/*
          Sized against the measurement, not by eye: at 0.085 the whole helix contributed 0.04%
          of the frame — forty lit pixels out of a million — which is indistinguishable from an
          empty scene. The station is the record of a life; it has to occupy some of the frame.
        */}
        <octahedronGeometry args={[0.24, 0]} />
        {/* Basic material: the marks are data, not surfaces to be lit. It also keeps them
            legible in all three moods without a light rig per station. */}
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </group>
  );
}
