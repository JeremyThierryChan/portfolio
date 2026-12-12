import { useFrame, useThree } from '@react-three/fiber';
import { Physics, RigidBody } from '@react-three/rapier';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { BLOCKS, STRENGTH } from './blocks.js';
import { STATIONS } from '../../system/stations.js';

/**
 * Station 01, made elastic.
 *
 * Loaded as a separate chunk, and only once the visitor has actually reached the station: the
 * engine is a WASM payload of well over a megabyte, and making every first visit pay for
 * twenty-five boxes would be a bad trade on a portfolio.
 *
 * WHAT RAPIER IS DOING HERE, AND WHY NOTHING COLLIDES.
 *
 * The blocks are real dynamic rigid bodies — Rapier integrates them and applies damping — but
 * they carry no collider. The pointer is a short-range repulsion field computed in JS. That is a
 * deliberate retreat from a purer design, and it was measured against one:
 *
 *   With colliders and a kinematic push sphere, blocks shoved into neighbours reached an
 *   equilibrium a few tenths of a unit from home and stayed there: the gentle servo pulling one
 *   way, contact forces pushing the other. Raising the servo rate did not fix it, and collision
 *   groups did not reliably stop blocks colliding with each other — switching to an explicit
 *   collider made the resting offset WORSE (0.049 to 0.255), which is the signature of a
 *   mechanism that is being nudged rather than understood.
 *
 * A station whose promise is "push the work and it comes back" cannot rest on a mechanism whose
 * equilibrium point is an accident. With no colliders there is no equilibrium to land in: the
 * only forces are the spring and the pointer.
 *
 * The cost is honest and stated: block-to-block collision does not happen. For a constellation
 * whose blocks float in their own space that is invisible, and it buys an interaction that
 * behaves the same way every time.
 *
 * Motion is a spring toward a slowly turning home, with two rates: a soft one while the visitor
 * is pushing, and a firmer one once they stop, so the station always reassembles.
 */

const ORIGIN = STATIONS.find((station) => station.id === '01').origin;

/** The constellation centre in world space; the probe reports where it projects. */
const CENTRE = new THREE.Vector3(...ORIGIN);

/** How far in front of the camera the pointer's influence is placed. */
const PUSH_DISTANCE = 8;

/** Servo rates, in 1/s. Soft while interacting, firm once the visitor stops. */
const SPRING = 3.2;
const SPRING_IDLE = 12;
const IDLE_AFTER = 1.2;

const MAX_SPEED = 9;

/**
 * Everything within this of the pointer is pushed outward.
 *
 * 1.15, not 0.4: a block is 0.3-0.5 across, and a much smaller radius only ever glances off one.
 */
const PUSH_RADIUS = 1.15;
const PUSH_STRENGTH = 9;

/** If a block ever gets further than this from home, put it back. */
const LOST = 6;

export default function CreationPhysics({ mood, reduced, selected, onSelect }) {
  const bodies = useRef([]);
  const spin = useRef(0);
  const idle = useRef(0);
  const engaged = useRef(false);
  const { camera, pointer } = useThree();
  const capture = useMemo(() => new URLSearchParams(window.location.search).has('capture'), []);
  const [active, setActive] = useState(true);

  /*
   * Step the world only while this station is the one being looked at. Twenty-five bodies cost
   * almost nothing, but a simulation nobody can see is still work done for no reason.
   */
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setActive(root.dataset.station === '01');
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['data-station'] });
    return () => observer.disconnect();
  }, []);

  /*
   * Nothing happens until the visitor moves.
   *
   * The pointer reads (0, 0) before the first pointermove, which would place the push field dead
   * centre — inside the constellation, permanently shoving the middle blocks aside. That measured
   * 0.19 units of displacement before anyone had touched the station.
   */
  useEffect(() => {
    const engage = () => { engaged.current = true; idle.current = 0; };
    window.addEventListener('pointermove', engage, { passive: true });
    return () => window.removeEventListener('pointermove', engage);
  }, []);

  /*
   * Homes in WORLD space: the stations origin is added here, because the bodies live in world
   * coordinates while their position prop is station-local.
   *
   * Omitting it drove all twenty-five blocks toward the world origin instead of the station —
   * the station rendered as a cluster off the left edge, and the probe still reported a healthy
   * 0.07 of displacement because the blocks had happily arrived at the wrong destination.
   */
  const homes = useMemo(
    () => BLOCKS.map((block) => new THREE.Vector3(...block.position).add(CENTRE)),
    [],
  );
  const target = useMemo(() => new THREE.Vector3(), []);
  const pushPoint = useMemo(() => new THREE.Vector3(), []);
  const direction = useMemo(() => new THREE.Vector3(), []);
  const centreScratch = useMemo(() => new THREE.Vector3(), []);
  const blockScratch = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    if (!reduced) spin.current += dt * 0.06;

    idle.current += dt;
    const spring = idle.current > IDLE_AFTER ? SPRING_IDLE : SPRING;

    const tilt = Math.sin(state.clock.elapsedTime * 0.08) * 0.12;
    const cosSpin = Math.cos(spin.current);
    const sinSpin = Math.sin(spin.current);
    const cosTilt = Math.cos(tilt);
    const sinTilt = Math.sin(tilt);

    if (engaged.current) {
      direction.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position).normalize();
      pushPoint.copy(camera.position).addScaledVector(direction, PUSH_DISTANCE);
    }

    let displaced = 0;
    let over = 0;

    bodies.current.forEach((body, index) => {
      if (!body) return;
      const home = homes[index];

      /*
       * Rotate the OFFSET from the station centre, then add the centre back exactly once.
       *
       * The first version rotated world coordinates: it turned z into an offset and then added
       * CENTRE.z a second time, and it tilted using the world y instead of the local one. Every
       * block was driven eleven units past the station — the frame measured 0% subject while the
       * displacement probe reported a healthy 0.07, because the blocks had faithfully arrived at
       * a target that was simply wrong.
       */
      const ox = home.x - CENTRE.x;
      const oy = home.y - CENTRE.y;
      const oz = home.z - CENTRE.z;

      const spunX = ox * cosSpin + oz * sinSpin;
      const spunZ = -ox * sinSpin + oz * cosSpin;

      target.set(
        CENTRE.x + spunX,
        CENTRE.y + (oy * cosTilt - spunZ * sinTilt),
        CENTRE.z + (oy * sinTilt + spunZ * cosTilt),
      );

      /*
       * The inspected block floats toward the camera by moving its own home.
       *
       * Nothing about the camera changes — the constellation keeps turning and the route keeps
       * its meaning — the block simply comes forward, which is the same language the station
       * already speaks (tier is distance).
       */
      if (selected !== null && BLOCKS[index].id === selected) {
        const ox = camera.position.x - target.x;
        const oy = camera.position.y - target.y;
        const oz = camera.position.z - target.z;
        const length = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1;
        target.x += (ox / length) * 1.1;
        target.y += (oy / length) * 1.1;
        target.z += (oz / length) * 1.1;
      }

      const position = body.translation();
      const dx = target.x - position.x;
      const dy = target.y - position.y;
      const dz = target.z - position.z;
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

      if (distance > displaced) displaced = distance;
      if (distance > 0.1) over += 1;

      // Safety valve: nothing may throw a block out of the constellation and leave it lost.
      if (distance > LOST) {
        body.setTranslation({ x: target.x, y: target.y, z: target.z }, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        return;
      }

      let vx = dx * spring;
      let vy = dy * spring;
      let vz = dz * spring;

      /*
       * The pointer as a field rather than an object.
       *
       * Falloff by distance inside the radius, so the edge of the influence is not a step: a
       * visitor brushing past the constellation gets a small push, and one driving through the
       * middle gets a large one.
       */
      if (engaged.current) {
        const px = position.x - pushPoint.x;
        const py = position.y - pushPoint.y;
        const pz = position.z - pushPoint.z;
        const reach = Math.sqrt(px * px + py * py + pz * pz);

        if (reach < PUSH_RADIUS && reach > 1e-4) {
          const power = (PUSH_STRENGTH * (1 - reach / PUSH_RADIUS)) / reach;
          vx += px * power;
          vy += py * power;
          vz += pz * power;
        }
      }

      const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
      if (speed > MAX_SPEED) {
        const scale = MAX_SPEED / speed;
        vx *= scale;
        vy *= scale;
        vz *= scale;
      }

      body.setLinvel({ x: vx, y: vy, z: vz }, true);
    });

    if (capture) {
      /*
       * The first block projected to the screen, so the harness can click an actual object
       * instead of guessing at the middle of the canvas.
       */
      let blockNdc = null;
      const first = bodies.current[0]?.translation();
      if (first) {
        const projected = blockScratch.set(first.x, first.y, first.z).project(camera);
        blockNdc = [Math.round(projected.x * 1000) / 1000, Math.round(projected.y * 1000) / 1000];
      }

      const centre = centreScratch.copy(CENTRE).project(camera);
      window.__sceneStats = {
        ...(window.__sceneStats ?? {}),
        '01': {
          blocks: BLOCKS.length,
          elastic: true,
          displaced: Math.round(displaced * 1000) / 1000,
          over,
          blockNdc,
          camera: [camera.position.x, camera.position.y, camera.position.z]
            .map((n) => Math.round(n * 100) / 100),
          centreNdc: [centre.x, centre.y, centre.z].map((n) => Math.round(n * 1000) / 1000),
          centreOnScreen: Math.abs(centre.x) < 1 && Math.abs(centre.y) < 1 && centre.z < 1,
        },
      };
    }
  });

  return (
    <Physics gravity={[0, 0, 0]} paused={!active}>
      {BLOCKS.map((block, index) => (
        <RigidBody
          key={block.id}
          ref={(node) => { bodies.current[index] = node; }}
          /*
           * LOCAL, while everything else here is world space. The position prop is an offset
           * inside the Physics world's parent; translation() and setLinvel() speak world
           * coordinates. Mixing them put every block |CENTRE| = 12.6 units from its own home,
           * and the station rendered empty until the servo dragged them back.
           */
          position={block.position}
          colliders={false}
          mass={1}
          linearDamping={1.6}
          angularDamping={1.6}
        >
          <mesh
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
        </RigidBody>
      ))}
    </Physics>
  );
}
