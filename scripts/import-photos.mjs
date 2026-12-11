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
 *   "large" variant is capped at the ORIGINAL width — upscaling adds bytes and no detail.
 *
 * WHY `sips` AND NOT A LIBRARY
 *   It is the one image tool present on this machine and it handles HEIC, which the pure
 *   EXIF reader does not. The import runs locally before committing, exactly like
 *   `make-og-image.py`, so a macOS-only build step is acceptable — but it is checked, and
 *   the script says so plainly if `sips` is missing rather than producing half an import.
 *
 * NAMING USES THE EDIT DATE, NOT THE CAPTURE DATE.
 *   The owner asked for this explicitly, and the data says why the obvious alternative is
 *   wrong: the EXIF `DateTime` tag is defined as "file change date and time", but cameras
 *   write it as the CAPTURE time — it matched the capture timestamp on 28 of these 31
 *   photographs, and only 3 had ever been updated by an editor. So the edit date is taken
 *   from the filesystem's modification time, which is what Finder shows as "Date Modified"
 *   and what actually records when the file was last saved or exported.
 *
 *   CONSEQUENCE TO KNOW ABOUT: a filesystem timestamp is not intrinsic to the file. Copying
 *   or restoring the folder can change it. If the dates ever look wrong, that is the reason,
 *   and `--dry-run` prints them before anything is written.
 *
 * WHAT IT CANNOT DO
 *   Titles beyond a date. A title is the owner's words. Every entry therefore carries the
 *   edit date (plus a per-day sequence so no two are identical) and an explicit TODO.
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

/**
 * A LOCAL calendar date from a filesystem timestamp.
 *
 * Deliberately not `toISOString()`: an edit at 23:30 in UTC+8 belongs to that day for the
 * person who made it, and UTC would file it under the previous one.
 */
function localDate(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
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

/* ── read everything first, so ordering can be by edit date ───────────────── */

const records = files.map((file) => {
  const path = join(SOURCE, file);
  const buf = readFileSync(path);
  const exif = readExif(buf);
  const dims = dimensions(path);
  if (!dims) fail(`could not read dimensions: ${file}`);
  const stat = statSync(path);
  return {
    file,
    exif,
    dims,
    /** The edit date: when this file was last written. See the header note. */
    editedAt: localDate(stat.mtime),
  };
});

// Newest edit first; ties broken by filename so the order is deterministic across runs.
records.sort((a, b) => (a.editedAt === b.editedAt
  ? a.file.localeCompare(b.file)
  : b.editedAt.localeCompare(a.editedAt)));

/*
 * Titles: the edit date, plus a sequence only where a day holds more than one photograph.
 * Several of these share a day, and thirteen identical titles would be both unreadable on
 * the grid and indistinguishable to a screen reader, so the sequence is not decoration.
 */
const perDate = new Map();
for (const record of records) perDate.set(record.editedAt, (perDate.get(record.editedAt) ?? 0) + 1);
const seen = new Map();
for (const record of records) {
  if (perDate.get(record.editedAt) === 1) {
    record.title = record.editedAt;
    continue;
  }
  const index = (seen.get(record.editedAt) ?? 0) + 1;
  seen.set(record.editedAt, index);
  record.title = `${record.editedAt} · ${String(index).padStart(2, '0')}`;
}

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
const stats = { noCamera: 0, noLens: 0, noCaptureDate: 0, no35: 0, resized: 0 };

records.forEach((record, index) => {
  const id = `p${String(index + 1).padStart(3, '0')}`;
  const { exif, dims, file } = record;

  if (!exif?.model) stats.noCamera++;
  if (!exif?.lens) stats.noLens++;
  if (!exif?.takenAt) stats.noCaptureDate++;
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
    edited: record.editedAt,
  };

  entries.push({
    id,
    editedAt: record.editedAt,
    takenAt: exif?.takenAt ?? '',
    image: `photos/${written.large}`,
    thumb: `photos/${written.thumb}`,
    imageStatus: 'real',
    width: dims.w,
    height: dims.h,
    spec,
    title: record.title,
  });
});

/* ── render the content module ────────────────────────────────────────────── */

const literal = (v) => (v === null || v === undefined ? 'null' : JSON.stringify(v));

const body = entries.map((e) => `  {
    id: '${e.id}',
    /**
     * \`editedAt\` is the filesystem modification date in LOCAL time — the edit date, and what
     * the gallery sorts and names by. \`takenAt\` is the EXIF capture timestamp, kept only
     * because the spec panel still shows it; empty when EXIF carried none.
     */
    editedAt: ${literal(e.editedAt)},
    takenAt: ${literal(e.takenAt)},
    image: ${literal(e.image)},
    thumb: ${literal(e.thumb)},
    imageStatus: 'real',
    width: ${e.width},
    height: ${e.height},
    /**
     * Capture settings, formatted at import time. Every field is independently nullable:
     * one photograph here has aperture, shutter and ISO but no body, lens or capture date,
     * and rendering it must degrade to "not recorded" rather than to a wrong value or a "?".
     * \`edited\` is always present — it comes from the filesystem, not from EXIF.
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
      edited: ${literal(e.spec.edited)},
    },
    /*
     * Generated from the EDIT date, with a per-day sequence. THIS IS THE ONE FIELD TO CHANGE
     * IF YOU WANT REAL TITLES — but note a re-import overwrites this file wholesale.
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
 * Structure: id, editedAt, takenAt, image, thumb, imageStatus, width, height, spec.
 * Copy: \`i18n.<locale>.title\` only.
 *
 * NAMING USES THE EDIT DATE (owner's instruction). \`editedAt\` is the file's modification
 * time in local time, which is what Finder shows as "Date Modified". The EXIF \`DateTime\`
 * tag is NOT used for this: it is defined as a modification timestamp but cameras write it
 * as the capture time — it matched the capture timestamp on 28 of these photographs.
 *
 * A filesystem timestamp is not intrinsic to the file, so copying or restoring the folder
 * can change these dates. That is the one caveat of this scheme.
 *
 * TODO(verify) — the titles are the edit date plus a per-day sequence, because a title is
 * the owner's words and this script must not invent one. The spec panel is the substance of
 * each entry, so nothing on the site is wrong as a result; it simply is not yet named.
 *
 * \`spec\` fields are independently nullable EXCEPT \`edited\`. One of these photographs has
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
  console.log('\n  edit date  | title                  | source file');
  for (const record of records) {
    console.log(`  ${record.editedAt} | ${record.title.padEnd(22)} | ${record.file.slice(0, 8)}`);
  }
} else {
  writeFileSync(CONTENT, output, 'utf8');
  console.log(`\nwrote ${CONTENT}`);
  console.log(`wrote ${entries.length * VARIANTS.length} image file(s) to public/photos`);
}

const dates = [...new Set(records.map((r) => r.editedAt))].sort().reverse();
console.log(`\n  photographs : ${entries.length}`);
console.log(`  resized     : ${stats.resized}`);
console.log(`  no body     : ${stats.noCamera}`);
console.log(`  no lens     : ${stats.noLens}`);
console.log(`  no capture date (EXIF, display only) : ${stats.noCaptureDate}`);
console.log(`  no 35mm eq. : ${stats.no35}`);
console.log(`  edit dates  : ${dates.length} distinct — ${dates.slice(0, 8).join(', ')}${dates.length > 8 ? ', …' : ''}`);
console.log('');
