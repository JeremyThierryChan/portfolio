/**
 * Render the built site in a real browser and MEASURE the frame.
 *
 * WHY MEASUREMENT AND NOT JUST SCREENSHOTS. A screenshot is for a human to look at; the agent
 * doing the work here cannot view images, so a PNG on disk would prove only that a file was
 * written. What it CAN do is read pixels out of the live canvas and reason about them
 * numerically. That is what this does, and it catches the failure that matters most in a
 * WebGL project: a scene that compiles, mounts, and renders a flat rectangle.
 *
 * The three assertions are deliberately blunt:
 *   1. the frame varies at all             → not a solid fill (std dev > threshold)
 *   2. the centre differs from the border  → the subject is actually in frame
 *   3. there are many distinct colours     → geometry and anti-aliasing, not one gradient
 *
 * Screenshots are still written, because a human may want to look and they cost nothing.
 *
 * Usage:
 *   node scripts/shoot.mjs                  → shots/<timestamp>/…
 *   node scripts/shoot.mjs --out shots/s0   → a named directory
 *   node scripts/shoot.mjs --no-build       → reuse the existing dist/
 */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

import { chromium } from '@playwright/test';
import { STATIONS, progressOf } from '../src/system/stations.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = resolve(ROOT, 'dist');
const BASE = '/portfolio';
/** Where the animated experience lives. The legacy Vue site owns BASE itself. */
const SITE = `${BASE}/archive`;

const argv = process.argv.slice(2);
const argValue = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : null;
};
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const OUT = resolve(ROOT, argValue('--out') ?? `shots/${stamp}`);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

/** Minimal static server that honours the deployment sub-path. */
function serve() {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    let pathname = decodeURIComponent(url.pathname);
    if (!pathname.startsWith(BASE)) { res.writeHead(404).end('outside base'); return; }
    pathname = pathname.slice(BASE.length) || '/';

    let file = resolve(DIST, `.${pathname}`);
    if (pathname.endsWith('/')) file = join(file, 'index.html');

    /*
     * Read FIRST, then write the status.
     *
     * The previous version called writeHead(200) and then awaited readFile inside the same
     * try — so a read that failed after the header was sent fell through to a second
     * writeHead(404) and crashed the server with ERR_HTTP_HEADERS_SENT. A static server that
     * dies on a missing file is worse than one that 404s.
     *
     * Resolution order: the file itself; then the same path as a directory (Astro emits
     * /scene/02/index.html); then the app shell, which is what a client route needs.
     */
    const attempt = async (candidate) => {
      try { return { body: await readFile(candidate), type: TYPES[extname(candidate)] }; }
      catch { return null; }
    };

    const found = (await attempt(file))
      ?? (await attempt(join(file, 'index.html')))
      ?? (await attempt(join(DIST, 'index.html')));

    if (!found) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'content-type': found.type ?? TYPES['.html'] });
    res.end(found.body);
  });
  return new Promise((done) => {
    server.listen(0, '127.0.0.1', () => done({ server, port: server.address().port }));
  });
}

/**
 * Read the canvas downsampled to a small grid and summarise it.
 *
 * `drawImage(webglCanvas)` is used rather than `toDataURL`, because the renderer runs with
 * `preserveDrawingBuffer: false` (the right default) and a direct data URL would come back
 * blank. Drawing into a 2D canvas samples the composited frame instead.
 */
async function sampleCanvas(page, grid = 96) {
  return page.evaluate((size) => {
    const canvas = document.querySelector('canvas');
    if (!canvas) return { error: 'no canvas' };

    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const ctx = off.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);

    let sr = 0; let sg = 0; let sb = 0;
    const colors = new Set();
    const lum = [];
    for (let i = 0; i < data.length; i += 4) {
      sr += data[i]; sg += data[i + 1]; sb += data[i + 2];
      // Quantise to 5 bits per channel so anti-aliasing noise does not inflate the count.
      colors.add(((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3));
      lum.push(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
    }
    const n = data.length / 4;
    const mean = [sr / n, sg / n, sb / n];
    const meanLum = (mean[0] + mean[1] + mean[2]) / 3;
    const variance = lum.reduce((acc, v) => acc + (v - meanLum) ** 2, 0) / n;

    const at = (x, y) => {
      const i = (y * size + x) * 4;
      return 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    };
    const inner = [Math.floor(size * 0.3), Math.floor(size * 0.7)];
    let centre = 0; let centreN = 0;
    for (let y = inner[0]; y < inner[1]; y++) {
      for (let x = inner[0]; x < inner[1]; x++) { centre += at(x, y); centreN++; }
    }
    let border = 0; let borderN = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (x >= inner[0] && x < inner[1] && y >= inner[0] && y < inner[1]) continue;
        border += at(x, y); borderN++;
      }
    }

    /*
     * "Lit" area and its centroid.
     *
     * Centre-versus-border contrast only means anything when the subject FILLS the middle. A
     * constellation of twenty-five small blocks is spread across the frame with background
     * between them, so its centre is mostly empty by design and contrast reads near zero while
     * the station is perfectly framed — which is exactly what happened here. Lit-pixel count
     * plus centroid catches the two failures that matter (nothing rendered; subject off-frame)
     * without punishing a sparse composition.
     */
    /*
     * "Subject" pixels DIFFER from the background, in either direction.
     *
     * The first version counted only pixels BRIGHTER than the corner. That silently assumed a
     * dark palette with a bright subject, and half of this site is the opposite: the morning and
     * noon moods are light backgrounds with dark geometry, so the same healthy frame measured 0%
     * subject. The check was time-of-day dependent — it passed every evening and failed every
     * morning, which is exactly how it was found.
     */
    const bgLum = 0.2126 * data[0] + 0.7152 * data[1] + 0.0722 * data[2];
    let subject = 0; let sumX = 0; let sumY = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (Math.abs(at(x, y) - bgLum) > 18) { subject++; sumX += x; sumY += y; }
      }
    }

    return {
      mean: mean.map((v) => Math.round(v)),
      stddev: Math.round(Math.sqrt(variance) * 10) / 10,
      colors: colors.size,
      centre: Math.round(centre / centreN),
      border: Math.round(border / borderN),
      contrast: Math.round(Math.abs(centre / centreN - border / borderN) * 10) / 10,
      /*
       * An 8x8 luminance map. A lit centroid tells you WHERE the brightness is but not what
       * shape it has; this is the cheapest way to see the shape as numbers when there is no eye
       * available.
       */
      grid: Array.from({ length: 8 }, (_, gy) => Array.from({ length: 8 }, (_, gx) => {
        let sum = 0; let count = 0;
        for (let y = Math.floor((gy * size) / 8); y < Math.floor(((gy + 1) * size) / 8); y++) {
          for (let x = Math.floor((gx * size) / 8); x < Math.floor(((gx + 1) * size) / 8); x++) {
            sum += at(x, y); count++;
          }
        }
        return Math.round(sum / count);
      })),
      subjectFraction: Math.round((subject / n) * 10000) / 10000,
      centroid: subject ? [
        Math.round((sumX / subject / size) * 1000) / 1000,
        Math.round((sumY / subject / size) * 1000) / 1000,
      ] : null,
      corner: [data[0], data[1], data[2]],
    };
  }, grid);
}

/*
 * `scroll` is a fraction of the scrollable height, and `expect` is the station the HUD should
 * report once the camera has settled there. Together they verify the load-bearing claim of the
 * whole site — that scrolling MOVES you — rather than photographing the front door twice.
 */
/**
 * Does this shot's route position sit at the photograph station?
 *
 * Named rather than repeated inline: the station ids are data (STATIONS), and a literal '02' in
 * two places is how a check silently keeps testing the old layout.
 */
/**
 * Where a given station sits along the route, derived from STATIONS.
 *
 * This was a literal fraction and had to be edited every time a station was added — 0.5, then
 * 1/3, then 1/4 — each time silently re-pointing older shots at a different station. Derived
 * once, it stops being a maintenance step.
 */
const scrollFor = (stationId) => {
  const index = STATIONS.findIndex((station) => station.id === stationId);
  if (index < 0) throw new Error(`no such station: ${stationId}`);
  return progressOf(index);
};

const storyExpectsPhotos = (shot) => shot.station === '02';

const shots = [
  { name: 'identity-1280', path: '/', station: '00', width: 1280, height: 800 },
  { name: 'identity-phone', path: '/', station: '00', width: 390, height: 844, isMobile: true },
  /* The light palettes are the ones the old metric silently failed. One shot proves they render. */
  { name: 'identity-morning', path: '/', station: '00', mood: 'morning', width: 1280, height: 800 },
  { name: 'creation-1280', path: '/', station: '01', width: 1280, height: 800 },
  { name: 'visual-1280', path: '/', station: '02', width: 1280, height: 800 },
  { name: 'visual-phone', path: '/', station: '02', width: 390, height: 844, isMobile: true },
  { name: 'language-1280', path: '/', station: '04', width: 1280, height: 800 },
  { name: 'exploration-1280', path: '/', station: '05', width: 1280, height: 800 },
  { name: 'archive-1280', path: '/', station: '06', width: 1280, height: 800 },
  /* Isolation shots: only one station on screen, to attribute anything unexplained. */
  /*
   * One isolation shot kept permanently: it asserts that station 05 is legible ON ITS OWN.
   * The others (solo-00/01/02) did their job — they named the station responsible for a bright
   * patch that reasoning had misattributed — and were removed once the layout was fixed.
   */
  { name: 'solo-05', path: '/', station: '05', extra: 'solo=05', width: 1280, height: 800 },
  { name: 'preview-02', path: '/scene/02', width: 1280, height: 800 },
];

const problems = [];
const results = [];

if (!existsSync(DIST)) {
  console.error('No dist/ — run `npm run build` first (or drop --no-build).');
  process.exit(1);
}
if (!argv.includes('--no-build')) {
  execFileSync('npm', ['run', 'build'], { cwd: ROOT, stdio: 'inherit' });
}

await mkdir(OUT, { recursive: true });
const { server, port } = await serve();
const browser = await chromium.launch({
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});

for (const shot of shots) {
  const context = await browser.newContext({
    viewport: { width: shot.width, height: shot.height },
    deviceScaleFactor: 1,
    isMobile: shot.isMobile ?? false,
    hasTouch: shot.isMobile ?? false,
  });
  const page = await context.newPage();

  const errors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(String(err)));

  const startedAt = Date.now();
  // ?capture=1 asks the renderer to preserve its drawing buffer; without it a read from
  // outside the frame is transparent black and indistinguishable from a broken scene.
  /*
   * The palette is pinned during capture. It normally follows the visitor's local clock, which
   * means two runs hours apart measure different colours — precisely the failure this round
   * uncovered. A fixed mood makes before/after numbers mean something.
   */
  const moodQuery = shot.mood ?? 'night';
  const query = `?capture=1&mood=${moodQuery}${shot.extra ? `&${shot.extra}` : ''}`;
  await page.goto(`http://127.0.0.1:${port}${SITE}${shot.path}${query}`, { waitUntil: 'load' });

  let mode = null;
  try {
    await page.waitForFunction(
      () => document.documentElement.dataset.render !== undefined,
      null,
      { timeout: 45000 },
    );
    mode = await page.evaluate(() => document.documentElement.dataset.render);
  } catch {
    problems.push(`${shot.name}: data-render never set within 45s`);
  }
  const ms = Date.now() - startedAt;

  /*
   * Is the renderer actually ON the page?
   *
   * Every other measurement in this file reads the canvas BUFFER, which is unaffected by where
   * the canvas sits in the document. A scoped stylesheet silently stopped positioning the canvas
   * and this harness reported a healthy, well-framed, sixty-frames-per-second site for nine
   * rounds while the canvas was a 300x150 element in the flow. Pixel statistics cannot catch
   * that; only the layout can.
   */
  if (mode === '3d') {
    /*
     * Poll, because the renderer measures its own surface a frame or two after mounting and
     * reads 300x150 until it does — the canvas default. Reading once turned a timing detail into
     * a terrifying report of a canvas that was never on the page.
     */
    let box = null;
    for (let attempt = 0; attempt < 30; attempt++) {
      box = await page.evaluate(() => {
        const canvas = document.querySelector('canvas');
        if (!canvas) return null;
        const rect = canvas.getBoundingClientRect();
        return {
          x: rect.x, y: rect.y, w: rect.width, h: rect.height,
          vw: window.innerWidth, vh: window.innerHeight,
        };
      });
      if (box && Math.abs(box.w - box.vw) <= 1 && Math.abs(box.h - box.vh) <= 1) break;
      await page.waitForTimeout(100);
    }

    if (!box) {
      problems.push(`${shot.name}: no canvas element, but the page claims 3d`);
    } else if (Math.abs(box.w - box.vw) > 1 || Math.abs(box.h - box.vh) > 1 || Math.abs(box.x) > 1 || Math.abs(box.y) > 1) {
      problems.push(
        `${shot.name}: the canvas does not fill the viewport — ${Math.round(box.w)}x${Math.round(box.h)} at ${Math.round(box.x)},${Math.round(box.y)} in a ${box.vw}x${box.vh} window`,
      );
    }
  }

  const targetScroll = shot.station ? scrollFor(shot.station) : shot.scroll;
  if (targetScroll !== undefined) {
    await page.evaluate((fraction) => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo(0, Math.round(max * fraction));
    }, targetScroll);

    // The rig eases toward the scroll position, so jump to settle before sampling.
    await page.waitForTimeout(1400);
  }

  // Station 02 mounts its textures on first scroll intent; wait for the probe rather than
  // guessing at a delay, then let a few frames land.
  if (storyExpectsPhotos({ station: shot.station, expect: shot.station })) {
    await page.waitForFunction(
      () => window.__sceneStats?.loaded === window.__sceneStats?.declared,
      null,
      { timeout: 30000 },
    ).catch(() => problems.push(`${shot.name}: textures never finished loading`));
  }

  await page.waitForTimeout(700); // let textures decode and a few frames land

  /*
   * Frame timing from inside the page. SwiftShader is not a GPU, so this is a FLOOR, not a
   * prediction of real-device performance — but a scene that takes 80 ms per frame here is
   * certainly too heavy, and that is worth failing on.
   */
  const perf = await page.evaluate(async () => {
    const times = [];
    await new Promise((done) => {
      let last = performance.now();
      let n = 0;
      const tick = (now) => {
        times.push(now - last);
        last = now;
        n += 1;
        if (n < 60) requestAnimationFrame(tick); else done();
      };
      requestAnimationFrame(tick);
    });
    const sorted = [...times].sort((a, b) => a - b);
    const sum = times.reduce((a, b) => a + b, 0);
    return {
      fps: Math.round((1000 / (sum / times.length)) * 10) / 10,
      medianMs: Math.round(sorted[Math.floor(sorted.length / 2)] * 10) / 10,
      p95Ms: Math.round(sorted[Math.floor(sorted.length * 0.95)] * 10) / 10,
    };
  });

  const sceneStats = await page.evaluate(() => window.__sceneStats ?? null);
  const renderer = await page.evaluate(() => window.__renderer ?? null);
  if (renderer) console.log('  renderer:', JSON.stringify(renderer));
  const sample = await sampleCanvas(page);
  const file = join(OUT, `${shot.name}.png`);
  await page.screenshot({ path: file });

  results.push({ shot: shot.name, mode, ms, sample, perf, sceneStats });
  console.log(`\n${shot.name}  mode=${mode}  boot=${ms}ms  ${perf.fps}fps (median ${perf.medianMs}ms, p95 ${perf.p95Ms}ms)`);
  console.log(`  sample: ${JSON.stringify(sample)}`);
  if (sceneStats) console.log(`  scene : ${JSON.stringify(sceneStats)}`);

  if (mode !== '3d') problems.push(`${shot.name}: mode is "${mode}", expected "3d"`);
  if (!sample || sample.error) {
    problems.push(`${shot.name}: ${sample?.error ?? 'no sample'}`);
  } else {
    if (sample.stddev < 4) problems.push(`${shot.name}: frame is nearly flat (stddev ${sample.stddev})`);
    if (sample.colors < 20) problems.push(`${shot.name}: only ${sample.colors} distinct colours`);

    // Framing, in a form that works for a solid ring, a dense corridor and a sparse field alike.
    if (sample.subjectFraction < 0.004) {
      problems.push(`${shot.name}: almost nothing is drawn (${(sample.subjectFraction * 100).toFixed(2)}% of the frame differs from the background)`);
    }
    if (!sample.centroid) {
      problems.push(`${shot.name}: no pixel differs from the background`);
    } else {
      const [cx, cy] = sample.centroid;
      if (Math.abs(cx - 0.5) > 0.25 || Math.abs(cy - 0.5) > 0.25) {
        problems.push(`${shot.name}: the drawn area is off-centre at ${JSON.stringify(sample.centroid)} — subject may be out of frame`);
      }
    }
  }
  const station = await page.evaluate(() => document.documentElement.dataset.station ?? null);
  if (shot.station && station !== shot.station) {
    problems.push(`${shot.name}: station is "${station}", expected "${shot.station}"`);
  }
  console.log(`  station: ${station ?? '(none)'}`);

  if (shot.path === '/scene/02') {
    if (!sceneStats) {
      problems.push(`${shot.name}: no __sceneStats — the capture probe is missing`);
    } else if (sceneStats.loaded !== sceneStats.declared) {
      problems.push(`${shot.name}: only ${sceneStats.loaded}/${sceneStats.declared} photographs loaded`);
    }
  }

  /*
   * Station 05's own probe. Fifty marks is the first station where a partial render would still
   * look busy, so the count is asserted rather than assumed.
   */
  if (shot.station === '06') {
    const six = sceneStats?.['06'];
    if (!six) problems.push(`${shot.name}: no station-06 probe`);
    else if (!six.centreOnScreen) {
      problems.push(`${shot.name}: the monolith projects off-screen at ${JSON.stringify(six.centreNdc)}`);
    }
  }

  if (shot.station === '05') {
    const five = sceneStats?.['05'];
    if (!five) problems.push(`${shot.name}: no station-05 probe`);
    else if (five.drawn !== five.marks) {
      problems.push(`${shot.name}: only ${five.drawn}/${five.marks} timeline marks drawn`);
    }
  }
  /*
   * Frame rate is a floor, not a prediction — and on a shared CI runner under CPU rasterisation
   * it measures the runner rather than the site. The gate stays at 20 fps locally and drops to a
   * catastrophic-only 5 in CI, where the useful signal is "the scene renders at all", not "how
   * fast". Locally the number is actionable; in CI it would only block deploys.
   */
  const fpsFloor = process.env.CI ? 5 : 20;
  if (perf.fps < fpsFloor) problems.push(`${shot.name}: ${perf.fps}fps under SwiftShader — too heavy`);
  else if (process.env.CI && perf.fps < 20) console.log(`  note: ${shot.name} ${perf.fps}fps — CI runner floor`);
  for (const err of errors.slice(0, 5)) problems.push(`${shot.name} console: ${err}`);

  await context.close();
}

/*
 * ── the two promises the comments make, actually tested ──────────────────────
 *
 * Every file in this project claims that (a) without WebGL nothing is hidden and nothing
 * breaks, and (b) reduced motion still travels, it just does not ease. Both were assertions
 * in prose. They are cheap to test and expensive to be wrong about, so they are tested here.
 */

/** Load a page in a context where WebGL is unavailable. */
async function checkNoWebGL() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function patched(type, ...rest) {
      // Returning null for webgl is what an old browser or a blocked context does.
      if (String(type).startsWith('webgl')) return null;
      return original.call(this, type, ...rest);
    };
  });
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${port}${SITE}/`, { waitUntil: 'load' });
  await page.waitForFunction(
    () => document.documentElement.dataset.render !== undefined,
    null,
    { timeout: 20000 },
  ).catch(() => {});

  const state = await page.evaluate(() => {
    const heading = document.querySelector('h1');
    const box = heading?.getBoundingClientRect();
    return {
      render: document.documentElement.dataset.render ?? null,
      canvases: document.querySelectorAll('canvas').length,
      heading: heading?.textContent?.trim() ?? '',
      headingVisible: Boolean(box && box.width > 40 && box.height > 10),
      // The static layer must still be painted, not just present in the DOM.
      headingOpacity: heading ? Number(getComputedStyle(heading).opacity) : 0,
    };
  });

  console.log('\nno-webgl fallback:', JSON.stringify(state));
  if (state.render !== 'fallback') problems.push(`no-webgl: data-render is "${state.render}", expected "fallback"`);
  if (state.canvases !== 0) problems.push(`no-webgl: ${state.canvases} canvas(es) still mounted`);
  if (!state.headingVisible) problems.push('no-webgl: the identity heading is not visible');
  if (state.headingOpacity < 0.9) problems.push(`no-webgl: heading opacity is ${state.headingOpacity}`);
  if (state.heading.length < 10) problems.push('no-webgl: heading text is empty');

  await context.close();
}

/** Load with prefers-reduced-motion and confirm travel still works. */
async function checkReducedMotion() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  // emulateMedia lives on the PAGE in this Playwright version, not on the context.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`http://127.0.0.1:${port}${SITE}/?capture=1`, { waitUntil: 'load' });
  await page.waitForFunction(
    () => document.documentElement.dataset.render !== undefined,
    null,
    { timeout: 20000 },
  ).catch(() => {});

  await page.evaluate(() => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo(0, max);
  });
  // Reduced motion sets progress directly, so a short settle is enough — if it needed a long
  // wait, that would itself be the bug.
  await page.waitForTimeout(400);

  const state = await page.evaluate(() => ({
    render: document.documentElement.dataset.render ?? null,
    station: document.documentElement.dataset.station ?? null,
  }));

  console.log('reduced motion:', JSON.stringify(state));
  if (state.render !== '3d') problems.push(`reduced-motion: data-render is "${state.render}"`);
  // Derived, not hardcoded: this check asserted "02" and started failing the moment a fourth
  // station made 05 the end of the route.
  const lastStation = STATIONS.at(-1).id;
  if (state.station !== lastStation) {
    problems.push(`reduced-motion: station is "${state.station}" after scrolling to the end, expected "${lastStation}" — travel should still work`);
  }

  await context.close();
}

/**
 * The archive must actually open.
 *
 * Station 06 exists to hand the visitor to the previous version of the site. That handoff is
 * the one thing in this project no in-browser measurement would catch: the monolith can be
 * beautifully framed while its destination 404s, and both the raycast and the HUD link would
 * fail silently. So the deployed path is fetched and its content inspected.
 */
/**
 * Keyboard and rail navigation.
 *
 * These are the only ways to reach a specific station without dragging a scrollbar, and until
 * now the site was essentially unusable without a wheel or a trackpad. Asserting the behaviour
 * rather than describing it is the difference between "we added keys" and "the keys work".
 */
/**
 * Wait until the page has stopped scrolling.
 *
 * Fixed waits were wrong here: smooth scrolling's duration scales with distance, so 1.8 s was
 * enough for a short hop and not for End. Polling for a stable scrollY is both correct and
 * usually faster.
 */
async function waitForSettledScroll(page, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  let previous = null;
  while (Date.now() < deadline) {
    const y = await page.evaluate(() => window.scrollY);
    if (y === previous) return y;
    previous = y;
    await page.waitForTimeout(120);
  }
  return previous;
}

/**
 * The physics station, tested by pushing it.
 *
 * Two claims are being checked, and the first is the one that would otherwise be a lie: that the
 * 2.2 MB physics chunk is actually deferred until the visitor arrives, and that the blocks really
 * do yield to the pointer and then come home. "We added Rapier" is not evidence of either.
 */
/**
 * Clicking a block must open its entry, and Escape must put it away.
 *
 * This is the one interaction that crosses the boundary the whole architecture is built
 * around — a raycast in WebGL driving server-rendered text — and it is worth asserting end to
 * end rather than describing. The click lands on the projected position of a real block, not on
 * the middle of the canvas.
 */
/**
 * The terminal: it opens, it answers, it travels, and it does not steal the keyboard.
 *
 * The last point is the one worth asserting. The page has a global key handler for arrows, Home
 * and End; a text field that let those through would walk the camera away while someone was
 * typing a command.
 */
async function checkTerminal() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${port}${SITE}/?capture=1&mood=night`, { waitUntil: 'load' });
  await page.waitForFunction(
    () => document.documentElement.dataset.render !== undefined,
    null,
    { timeout: 30000 },
  ).catch(() => {});
  await page.waitForTimeout(800);

  const state = () => page.evaluate(() => ({
    open: !!document.querySelector('.terminal') && !document.querySelector('.terminal').hidden,
    out: document.querySelector('.terminal__out')?.textContent ?? '',
    station: document.documentElement.dataset.station ?? null,
  }));

  await page.keyboard.press('`');
  await page.waitForTimeout(300);
  let now = await state();
  if (!now.open) {
    problems.push('terminal: pressing backquote did not open it');
    await context.close();
    return;
  }

  await page.keyboard.type('stations');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  now = await state();
  const listed = STATIONS.every((station) => now.out.includes(station.id));
  console.log('terminal: stations listed', listed, '| output length', now.out.length);
  if (!listed) problems.push('terminal: `stations` did not list every station');

  await page.keyboard.type('go 04');
  await page.keyboard.press('Enter');
  await page.waitForFunction(
    () => document.documentElement.dataset.station === '04',
    null,
    { timeout: 15000 },
  ).catch(() => problems.push('terminal: `go 04` did not travel'));

  /*
   * With the input focused, arrows must edit the field and nothing else. Focus the input again
   * first, since the station change may have moved it.
   */
  await page.evaluate(() => document.querySelector('.terminal__input')?.focus());
  const before = (await state()).station;
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(600);
  const after = (await state()).station;
  console.log('terminal: arrows in the input', before, '→', after);
  if (before !== after) {
    problems.push(`terminal: arrow keys moved the camera (${before} → ${after}) — the input is leaking keys`);
  }

  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  now = await state();
  if (now.open) problems.push('terminal: Escape did not close it');

  await context.close();
}

async function checkInspector() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${port}${SITE}/?capture=1&mood=night`, { waitUntil: 'load' });
  await page.waitForFunction(
    () => document.documentElement.dataset.render !== undefined,
    null,
    { timeout: 30000 },
  ).catch(() => {});

  await page.evaluate(() => {
    const button = [...document.querySelectorAll('.rail__item')]
      .find((b) => b.getAttribute('aria-label')?.startsWith('01'));
    button?.click();
  });
  await page.waitForFunction(
    () => document.documentElement.dataset.station === '01',
    null,
    { timeout: 12000 },
  ).catch(() => {});

  await page.waitForFunction(
    () => window.__sceneStats?.['01']?.blockNdc != null,
    null,
    { timeout: 25000 },
  ).catch(() => problems.push('inspector: no block position to click'));

  /*
   * Find a block by asking the page, not by arithmetic.
   *
   * The first version computed a screen position from a projected coordinate read a few frames
   * earlier. The constellation turns continuously, so by the time the click landed the block had
   * moved — sometimes out from under the cursor entirely. Scanning for the position where the
   * cursor actually changes is self-checking: if no point in the spiral is over a block, the test
   * says so instead of clicking into empty space.
   */
  let screenX = null;
  let screenY = null;
  const centreX = 640;
  const centreY = 400;

  for (let attempt = 0; attempt < 40 && screenX === null; attempt++) {
    const angle = attempt * 2.399963;
    const radius = 4 * Math.sqrt(attempt);
    const x = centreX + Math.cos(angle) * radius * 6;
    const y = centreY + Math.sin(angle) * radius * 5;
    await page.mouse.move(x, y);
    await page.waitForTimeout(60);
    const cursor = await page.evaluate(() => document.body.style.cursor);
    if (cursor === 'pointer') { screenX = x; screenY = y; }
  }

  if (screenX === null) {
    problems.push('inspector: no block was under the cursor anywhere near the constellation centre');
    await context.close();
    return;
  }

  console.log(`inspector: block under the cursor at ${Math.round(screenX)},${Math.round(screenY)}`);

  await page.waitForTimeout(120);
  await page.mouse.down();
  await page.waitForTimeout(80);
  await page.mouse.up();
  await page.waitForTimeout(400);
  const opened = await page.evaluate(() => {
    const aside = document.querySelector('.inspector');
    const selected = document.documentElement.dataset.selected ?? null;
    const shown = [...document.querySelectorAll('.inspector__item')]
      .filter((item) => !item.hidden);
    return {
      selected,
      asideExists: !!aside,
      items: document.querySelectorAll('.inspector__item').length,
      asideVisible: !!aside && !aside.hidden,
      count: shown.length,
      project: shown[0]?.dataset.project ?? null,
      title: shown[0]?.querySelector('.inspector__title')?.textContent?.trim() ?? null,
    };
  });

  console.log('inspector: opened', JSON.stringify(opened));

  if (!opened.asideVisible) problems.push('inspector: clicking a block opened no panel');
  if (opened.count !== 1) problems.push(`inspector: ${opened.count} entries visible, expected 1`);
  if (opened.selected && opened.project !== opened.selected) {
    problems.push(`inspector: showing project ${opened.project} for selected ${opened.selected}`);
  }
  if (!opened.title) problems.push('inspector: the entry has no title');

  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  const closed = await page.evaluate(() => {
    const aside = document.querySelector('.inspector');
    return {
      asideVisible: !!aside && !aside.hidden,
      selected: document.documentElement.dataset.selected ?? null,
    };
  });

  console.log('inspector: after Escape', JSON.stringify(closed));
  if (closed.asideVisible) problems.push('inspector: Escape did not close the panel');
  if (closed.selected !== null) problems.push(`inspector: Escape left "${closed.selected}" selected`);

  await context.close();
}

async function checkPhysics() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  const requested = new Set();
  page.on('request', (request) => requested.add(request.url()));

  await page.goto(`http://127.0.0.1:${port}${SITE}/?capture=1&mood=night`, { waitUntil: 'load' });
  await page.waitForFunction(
    () => document.documentElement.dataset.render !== undefined,
    null,
    { timeout: 30000 },
  ).catch(() => {});
  await page.waitForTimeout(1200);

  const eager = [...requested].filter((url) => url.includes('CreationPhysics'));
  if (eager.length > 0) {
    problems.push(`physics: the physics chunk was fetched on the ENTRY station (${eager[0]}) — it is not lazy`);
  }

  // Arrive at station 01 through the rail, which is the path a visitor would take.
  await page.evaluate(() => {
    const button = [...document.querySelectorAll('.rail__item')]
      .find((b) => b.getAttribute('aria-label')?.startsWith('01'));
    button?.click();
  });
  await page.waitForFunction(
    () => document.documentElement.dataset.station === '01',
    null,
    { timeout: 12000 },
  ).catch(() => problems.push('physics: never arrived at station 01'));

  const loaded = await page.waitForFunction(
    () => window.__sceneStats?.['01']?.elastic === true,
    null,
    { timeout: 30000 },
  ).then(() => true).catch(() => false);

  if (!loaded) {
    problems.push('physics: the elastic version never initialised at station 01');
    await context.close();
    return;
  }

  const read = () => page.evaluate(() => ({
    displaced: window.__sceneStats['01'].displaced ?? null,
    over: window.__sceneStats['01'].over ?? null,
    worst: window.__sceneStats['01'].worst ?? null,

  }));

  /*
   * Let it settle before reading "rest".
   *
   * The station has been turning since it mounted, so on arrival the blocks are already a little
   * behind their rotated home positions and the servo needs a second to close the gap. Reading
   * immediately measured 0.19 of rotation offset and called it a failure.
   */
  await page.waitForTimeout(1500);
  const rest = await read();

  /*
   * Sweep, sampling as we go.
   *
   * Reading once after the sweep measured nothing: the servo had already pulled the blocks home
   * before the sample was taken. The peak has to be taken during the interaction.
   */
  let pushed = { displaced: 0, over: 0, worst: null };
  for (let step = 0; step < 22; step++) {
    const angle = (step / 22) * Math.PI * 2;
    await page.mouse.move(640 + Math.cos(angle) * 170, 400 + Math.sin(angle) * 120);
    await page.waitForTimeout(28);
    const now = await read();
    if (now.displaced > pushed.displaced) pushed = now;
  }

  /*
   * Move the pointer AWAY before measuring the return.
   *
   * The sphere is physical: leaving it parked on the constellation holds the blocks it touches
   * away, which is correct behaviour and not a failure to recover. The question is whether they
   * come home once nothing is touching them.
   */
  await page.mouse.move(24, 24);
  await page.waitForTimeout(2600);
  const returned = await read();

  console.log(
    `physics: rest ${rest.displaced} → push ${pushed.displaced} (${pushed.over} blocks moving) → return ${returned.displaced} (${returned.over} off)`,
  );

  /*
   * REST is not zero, and should not be asserted as zero.
   *
   * The constellation turns continuously, so every block trails its moving home by a small
   * amount — measured 0.073 with nothing over 0.1. That is the servo tracking a moving target,
   * not an error, and a threshold of 0.05 would have failed a healthy station.
   */
  if (!(rest.displaced < 0.12)) {
    problems.push(`physics: blocks were already displaced at rest (${rest.displaced})`);
  }
  if (!(rest.over === 0)) {
    problems.push(`physics: ${rest.over} blocks were heavily off home before any input`);
  }
  if (!(pushed.displaced > 0.15 && pushed.over > 0)) {
    problems.push(`physics: the pointer moved nothing (displacement ${pushed.displaced}, ${pushed.over} blocks)`);
  }
  if (!(returned.displaced < 0.12 && returned.over === 0)) {
    problems.push(`physics: the blocks never came back (pushed ${pushed.displaced}, after ${returned.displaced}, ${returned.over} still off)`);
  }

  await context.close();
}

async function checkNavigation() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${port}${SITE}/?capture=1&mood=night`, { waitUntil: 'load' });
  await page.waitForFunction(
    () => document.documentElement.dataset.render !== undefined,
    null,
    { timeout: 30000 },
  ).catch(() => {});

  /**
   * Wait for the CAMERA to arrive, not for the scroll bar to stop.
   *
   * The rig eases toward the scroll position, so the scroll settles first and the station label
   * follows a beat later. Polling scrollY was therefore the wrong signal: it returned while the
   * camera was still in flight, and the check read a station the visitor had already left.
   */
  const waitForStation = async (id) => {
    try {
      await page.waitForFunction(
        (expected) => document.documentElement.dataset.station === expected,
        id,
        /*
         * 30 s, and the reason is a known hitch rather than caution.
         *
         * Travelling the whole route at once passes through station 02, which mounts the image
         * corridor; decoding its first batch stalls the frame loop long enough that a fast sweep
         * parks mid-route. The camera always gets there eventually, so the assertion is about
         * arrival, not speed — but the hitch is real for a visitor and is recorded in the README.
         */
        { timeout: 30000 },
      );
      return true;
    } catch {
      return false;
    }
  };

  const read = () => page.evaluate(() => ({
    station: document.documentElement.dataset.station ?? null,
    current: [...document.querySelectorAll('.rail__item')]
      .filter((b) => b.getAttribute('aria-current') === 'true').length,
    progressVar: getComputedStyle(document.documentElement).getPropertyValue('--progress').trim(),
    travelVar: getComputedStyle(document.documentElement).getPropertyValue('--travel').trim(),
  }));

  const railCount = await page.evaluate(() => document.querySelectorAll('.rail__item').length);
  if (railCount !== STATIONS.length) {
    problems.push(`navigation: ${railCount} rail items for ${STATIONS.length} stations`);
  }

  const last = STATIONS.at(-1).id;
  const first = STATIONS[0].id;
  const second = STATIONS[1].id;
  const middle = STATIONS[Math.floor(STATIONS.length / 2)].id;

  await page.keyboard.press('End');
  if (!(await waitForStation(last))) {
    const state = await read();
    problems.push(`navigation: End never reached "${last}" (got "${state.station}")`);
  }
  let state = await read();
  console.log('nav: End →', JSON.stringify(state));
  if (state.current !== 1) problems.push(`navigation: ${state.current} rail items marked current, expected 1`);

  await page.keyboard.press('Home');
  if (!(await waitForStation(first))) {
    const now = await read();
    problems.push(`navigation: Home never reached "${first}" (got "${now.station}")`);
  }
  state = await read();
  console.log('nav: Home →', JSON.stringify(state));

  await page.keyboard.press('ArrowDown');
  if (!(await waitForStation(second))) {
    const now = await read();
    problems.push(`navigation: ArrowDown never reached "${second}" (got "${now.station}")`);
  }
  state = await read();
  console.log('nav: ArrowDown →', JSON.stringify(state));

  await page.evaluate((id) => {
    const button = [...document.querySelectorAll('.rail__item')]
      .find((b) => b.getAttribute('aria-label')?.startsWith(id));
    button?.click();
  }, middle);
  if (!(await waitForStation(middle))) {
    const now = await read();
    problems.push(`navigation: rail click never reached "${middle}" (got "${now.station}")`);
  }
  state = await read();
  console.log('nav: rail click →', JSON.stringify(state));
  if (Number(state.progressVar) < 0.3) {
    problems.push(`navigation: --progress is "${state.progressVar}" at a mid-route station`);
  }

  /*
   * The travel signal must rise while moving and fall back to zero once still, or the veil is
   * either always on or never on. Both directions are asserted.
   */
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'auto' }));
  await waitForStation(first);
  await page.keyboard.press('End');
  await page.waitForTimeout(300);
  const moving = Number((await read()).travelVar);

  let settled = moving;
  for (let i = 0; i < 60 && settled > 0.06; i++) {
    await page.waitForTimeout(200);
    settled = Number((await read()).travelVar);
  }

  console.log('nav: --travel moving', moving, '→ settled', settled);
  if (!(moving > 0.01)) {
    problems.push(`navigation: --travel is "${moving}" while travelling — the veil never lights up`);
  }
  if (settled > 0.06) {
    problems.push(`navigation: --travel is still "${settled}" after settling`);
  }

  await context.close();
}


async function checkArchiveReachable() {
  /*
   * Both entry points, and which site is at which.
   *
   * Since the swap: the ROOT is the legacy Vue application (it mounts #app), and /archive/ is
   * the animated Astro experience. Checking only that a URL returns 200 would pass if the two
   * were swapped back by accident, so each is identified by what it actually contains.
   */
  const root = await page_request(`http://127.0.0.1:${port}${BASE}/`);
  const archive = await page_request(`http://127.0.0.1:${port}${SITE}/`);
  console.log('root   :', root.status, root.bytes + ' bytes', root.hasMount ? 'has #app' : 'NO #app');
  console.log('archive:', archive.status, archive.bytes + ' bytes', archive.hasStage ? 'has .stage' : 'NO .stage');

  if (root.status !== 200 || !root.hasMount) {
    problems.push('root: the legacy Vue site is not at the site root — it has no #app mount point');
  }
  if (archive.status !== 200 || !archive.hasStage) {
    problems.push('archive: the animated experience is not at /archive/ — it has no .stage element');
  }
}

/** Fetch a URL from the same static server the browser is using. */
async function page_request(url) {
  const res = await fetch(url);
  const body = await res.text();
  return {
    status: res.status,
    bytes: Buffer.byteLength(body, 'utf8'),
    hasMount: /id="app"/.test(body),
    hasStage: /class="stage"/.test(body),
  };
}

if (!argv.includes('--shots-only')) {
  await checkNoWebGL();
  await checkReducedMotion();
  await checkArchiveReachable();
  await checkNavigation();
  await checkPhysics();
  await checkInspector();
  await checkTerminal();
}

await browser.close();
server.close();

await writeFile(join(OUT, 'report.json'), JSON.stringify({ results, problems }, null, 2));

console.log('\nScreenshots: ' + OUT);
if (problems.length) {
  console.error('\nPROBLEMS');
  for (const p of problems) console.error('  ✗ ' + p);
  process.exit(1);
}
console.log('OK — every frame varies, has distinct colours, and puts content in the centre.');
