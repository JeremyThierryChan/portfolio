/**
 * Import photographs from `待添加内容/` into the gallery.
 *
 * WHAT IT DOES
 *   1. Reads every JPEG/PNG/HEIC in the folder.
 *   2. Extracts capture metadata via `lib/exif.mjs` (pure JS, so it does not depend on
 *      Spotlight having indexed a file the owner just dragged in).
 *   3. Writes two web-sized JPEGs per photograph into `public/photos/`.
 *   4. Regenerates `src/content/photos.js` from scratch — the folder is the source of
 *      truth, and a hand-edited generated file would silently diverge from it.
 *
 * WHY TWO SIZES
 *   The grid needs small files; the lightbox needs a large one. Reusing one size means
 *   either a slow grid or a soft lightbox. The originals here are ~1086px wide, so the
 *   "large" variant is capped at the ORIGINAL width — upscaling would add bytes and no
 *   detail.
 *
 * WHY `sips` AND NOT A LIBRARY
 *   It is the one image tool present on this machine and it handles HEIC, which the pure
 *   EXIF reader does not. The import runs locally before committing, exactly like
 *   `make-og-image.py`, so a macOS-only build step is acceptable — but it is checked, and
 *   the script says so plainly if `sips` is missing rather than producing half an import.
 *
 * WHAT IT CANNOT DO
 *   Titles and captions. Those are the owner's words. Every generated entry carries a
 *   neutral date as its title and an explicit TODO; nothing is invented.
 *
 * Usage:
 *   node scripts/import-photos.mjs            import and regenerate
 *   node scripts/import-photos.mjs --dry-run  report what would happen, write nothing
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  readExif, formatShutter, formatAperture, formatFocal, formatCamera, formatDate,
} from './lib/exif.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = resolve(ROOT, '待添加内容');
const OUT = resolve(ROOT, 'public/photos');
const CONTENT = resolve(ROOT, 'src/content/photos.js');

const DRY = process.argv.includes('--dry-run');
const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.heic', '.heif', '.webp']);

/** The two variants written per photograph. Capped at the source width, so never upscaled. */
const VARIANTS = [
  { suffix: 'large', maxWidth: 1600, quality: 82 },
  { suffix: 'thumb', maxWidth: 640, quality: 78 },
];

function fail(message) {
  console.error(`\n  ✗ ${message}\n`);
  process.exit(1);
}

if (!existsSync(SOURCE)) fail(`source folder not found: ${SOURCE}`);

// `sips` is macOS-only; say so instead of writing a partial import.
try {
  execFileSync('sips', ['--version'], { stdio: 'ignore' });
} catch {
  fail('sips is required (macOS). It converts HEIC and resizes; no other tool here can.');
}

const files = readdirSync(SOURCE)
  .filter((f) => IMAGE_EXT.has(extname(f).toLowerCase()))
  .filter((f) => statSync(join(SOURCE, f)).isFile())
  .sort();

if (!files.length) fail(`no images in ${SOURCE}`);

/** Pixel dimensions via sips, which works for HEIC as well as JPEG. */
function dimensions(path) {
  const out = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', path], { encoding: 'utf8' });
  const w = Number(out.match(/pixelWidth:\s*(\d+)/)?.[1]);
  const h = Number(out.match(/pixelHeight:\s*(\d+)/)?.[1]);
  return Number.isFinite(w) && Number.isFinite(h) ? { w, h } : null;
}

/* ── read everything first, so ordering can be by capture date ────────────── */

const records = files.map((file) => {
  const path = join(SOURCE, file);
  const buf = readFileSync(path);
  const exif = readExif(buf);
  const dims = dimensions(path);
  if (!dims) fail(`could not read dimensions: ${file}`);
  return {
    file,
    exif,
    dims,
    // EXIF local time is what a photographer means by "when". Undated files sink to the end.
    sortKey: exif?.takenAt ?? '9999:99:99 99:99:99',
  };
});

records.sort((a, b) => (a.sortKey === b.sortKey
  ? a.file.localeCompare(b.file)
  : a.sortKey.localeCompare(b.sortKey)));

/* ── write the variants ───────────────────────────────────────────────────── */

if (!DRY && !existsSync(OUT)) mkdirSync(OUT, { recursive: true });

// Old generated files go first: without this, re-importing a shorter set leaves orphans
// that the page never references but that still ship in `dist/`.
if (!DRY) {
  for (const name of readdirSync(OUT)) {
    if (/^p\d+-(large|thumb)\.jpg$/.test(name)) unlinkSync(join(OUT, name));
  }
}

const entries = [];
const stats = { noCamera: 0, noLens: 0, noDate: 0, no35: 0, resized: 0 };

records.forEach((record, index) => {
  const id = `p${String(index + 1).padStart(3, '0')}`;
  const { exif, dims, file } = record;

  if (!exif?.model) stats.noCamera++;
  if (!exif?.lens) stats.noLens++;
  if (!exif?.takenAt) stats.noDate++;
  if (!exif?.focalLength35) stats.no35++;

  const written = {};
  for (const variant of VARIANTS) {
    const width = Math.min(variant.maxWidth, dims.w);
    const name = `${id}-${variant.suffix}.jpg`;
    written[variant.suffix] = name;
    if (DRY) continue;
    execFileSync('sips', [
      '-s', 'format', 'jpeg',
      '-s', 'formatOptions', String(variant.quality),
      '--resampleWidth', String(width),
      join(SOURCE, file),
      '--out', join(OUT, name),
    ], { stdio: 'ignore' });
    stats.resized++;
  }

  // Display strings, formatted once here so the page holds no formatting logic.
  const spec = {
    camera: formatCamera(exif?.make, exif?.model),
    lens: exif?.lens ?? null,
    focal: formatFocal(exif?.focalLength),
    focal35: exif?.focalLength35 ? `${exif.focalLength35} mm` : null,
    aperture: formatAperture(exif?.fNumber),
    shutter: formatShutter(exif?.exposureTime),
    iso: typeof exif?.iso === 'number' ? String(exif.iso) : null,
    date: formatDate(exif?.takenAt),
  };

  /*
   * A neutral title, not an invented one. The capture date is the only caption this
   * script can state truthfully, and `description` is deliberately absent rather than
   * empty — the owner supplies names, and a generated placeholder would read as finished
   * work. See the TODO at the top of the generated file.
   */
  entries.push({
    id,
    sortKey: exif?.takenAt ?? '',
    image: `photos/${written.large}`,
    thumb: `photos/${written.thumb}`,
    imageStatus: 'real',
    width: dims.w,
    height: dims.h,
    spec,
    title: spec.date ?? '',
  });
});

/* ── render the content module ────────────────────────────────────────────── */

const literal = (v) => (v === null || v === undefined ? 'null' : JSON.stringify(v));

const body = entries.map((e) => `  {
    id: '${e.id}',
    /**
     * Sort key from EXIF, kept so the gallery can order by capture time rather than by
     * array position. Empty for the one photograph whose EXIF carries settings but no date.
     */
    takenAt: ${literal(e.sortKey)},
    image: ${literal(e.image)},
    thumb: ${literal(e.thumb)},
    imageStatus: 'real',
    width: ${e.width},
    height: ${e.height},
    /**
     * Capture settings, formatted at import time. Every field is independently nullable:
     * one photograph here has aperture, shutter and ISO but no body, lens or date, and
     * rendering it must degrade to "not recorded" rather than to a wrong value or a "?".
     */
    spec: {
      camera: ${literal(e.spec.camera)},
      lens: ${literal(e.spec.lens)},
      focal: ${literal(e.spec.focal)},
      focal35: ${literal(e.spec.focal35)},
      aperture: ${literal(e.spec.aperture)},
      shutter: ${literal(e.spec.shutter)},
      iso: ${literal(e.spec.iso)},
      date: ${literal(e.spec.date)},
    },
    /*
     * Generated from the capture date. THIS IS THE ONE FIELD TO EDIT BY HAND IF YOU WANT
     * REAL TITLES — but edit it in the source folder's workflow and re-run, or note that a
     * re-import overwrites this file wholesale.
     */
    i18n: {
      en: { title: ${literal(e.title)} },
      zh: { title: ${literal(e.title)} },
    },
  },`).join('\n\n');

const output = `/**
 * Photographs — GENERATED, do not hand-edit.
 *
 * Generated by \`scripts/import-photos.mjs\` from the images in \`待添加内容/\`. The folder is
 * the source of truth: re-running the import regenerates this file from scratch and
 * deletes any generated file in \`public/photos/\` that is no longer referenced, so a manual
 * edit here is lost on the next run.
 *
 * Structure: id, takenAt, image, thumb, imageStatus, width, height, spec.
 * Copy: \`i18n.<locale>.title\` only.
 *
 * TODO(verify) — the titles are the capture date, because a title is the owner's words and
 * this script must not invent one. Nothing on the site is wrong as a result: the spec panel
 * is the substance of each entry. Give the photographs names and this becomes a finished
 * gallery.
 *
 * \`spec\` fields are independently nullable on purpose. One of these photographs has
 * aperture, shutter and ISO but no body, lens or capture date in its EXIF, so every reader
 * must degrade to "not recorded" per row instead of printing an empty cell or a placeholder
 * character.
 */

export const photos = [
${body}
];
`;

if (DRY) {
  console.log(`\nDRY RUN — ${entries.length} photograph(s) would be imported`);
} else {
  writeFileSync(CONTENT, output, 'utf8');
  console.log(`\nwrote ${CONTENT}`);
  console.log(`wrote ${entries.length * VARIANTS.length} image file(s) to public/photos`);
}

console.log(`\n  photographs : ${entries.length}`);
console.log(`  resized     : ${stats.resized}`);
console.log(`  no body     : ${stats.noCamera}`);
console.log(`  no lens     : ${stats.noLens}`);
console.log(`  no date     : ${stats.noDate}`);
console.log(`  no 35mm eq. : ${stats.no35}`);
const byCamera = new Map();
for (const record of records) {
  const key = formatCamera(record.exif?.make, record.exif?.model) ?? '(no body tag)';
  byCamera.set(key, (byCamera.get(key) ?? 0) + 1);
}
for (const [camera, count] of byCamera) console.log(`    ${camera.padEnd(22)} ${count}`);
console.log('');
