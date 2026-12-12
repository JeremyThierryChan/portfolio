import { projects } from '../../../legacy/src/content/projects.js';

/**
 * The constellation's geometry: where every project block sits in station 01.
 *
 * Extracted from the scene so the visual version and the physics version cannot disagree about
 * the layout. They are two renderings of one arrangement — the static cluster you see on arrival
 * and the elastic one you can push — and if the numbers lived in both files they would drift the
 * first time a size was tuned.
 */

/** Shell radii per tier. */
/*
 * Radii are chosen against the camera, not in the abstract.
 *
 * The camera stands 8 units back with a 42° field of view, so the visible half-height there is
 * about 3.1. A 2.1 outer radius fills roughly 68% of it — enough to read as a constellation,
 * with background at the edges so it still reads as an object in space. The first attempt used
 * 2.75 from 6.5 units, which overflowed the frame vertically; the measurement caught it as a
 * centre/border contrast of 4.1, and "content everywhere" is indistinguishable from "no subject"
 * to any framing check.
 */
export const SHELL = { featured: [0.45, 0.9], listed: [1.0, 1.5], archived: [1.65, 2.1] };

/*
 * Sizes are tuned by measurement, not by eye — there is no eye here.
 *
 * At 0.3/0.22/0.15 the harness reported 0.20% of the frame drawn, against 4.6% for the identity
 * ring and 3.3% for the image corridor: the constellation was there, centred, and effectively
 * invisible. Blocks are ~1.7x these and the camera is closer.
 */
export const SIZE = { featured: 0.5, listed: 0.38, archived: 0.26 };

/** Emissive strength per tier. Archived blocks still glow a little — see Creation.jsx. */
export const STRENGTH = { featured: 1.0, listed: 0.65, archived: 0.4 };

export function makeRandom(seed) {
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
 * top of each other and the inner shell — the six that matter most — would look sparse while the
 * outer one looked crowded.
 */
export const BLOCKS = (() => {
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
