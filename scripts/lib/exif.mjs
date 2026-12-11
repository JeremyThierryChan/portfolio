/**
 * A minimal EXIF reader for JPEG, with no dependencies.
 *
 * WHY NOT A LIBRARY OR A SHELL TOOL.
 *
 * The only shell option on this machine is `sips`, which exposes pixel dimensions but not
 * lens, aperture, shutter or ISO — so it cannot do this job. `mdls` can, but it reads
 * macOS Spotlight, and a file dragged in a minute ago is routinely not indexed yet: the
 * same command returns nothing for the first few seconds. A build step that works only
 * when Spotlight happens to have caught up is worse than no build step, because it fails
 * intermittently and silently produces entries with no specs.
 *
 * So the primary reader is this file — a straightforward JPEG APP1/TIFF walk, deterministic
 * and testable against real photographs — and `import-photos.mjs` falls back to `mdls`
 * ONLY for formats this does not parse (HEIC), which is where Spotlight's indexing is
 * genuinely irreplaceable.
 *
 * Scope: the tags a photography gallery actually displays. Not XMP, not MakerNotes, not
 * GPS (publishing capture coordinates by accident is a privacy decision the owner has not
 * made).
 */

/** Tag numbers we care about, by IFD. */
const TAGS = {
  // IFD0
  make: 0x010f,
  model: 0x0110,
  orientation: 0x0112,
  // Exif IFD
  exifIfd: 0x8769,
  exposureTime: 0x829a,
  fNumber: 0x829d,
  isoSpeed: 0x8827,
  /** EXIF spec: "file change date and time" — the EDIT date, not the capture date. */
  dateTime: 0x0132,
  dateTimeOriginal: 0x9003,
  /** When the image was written out. Often identical to the capture date. */
  dateTimeDigitized: 0x9004,
  focalLength: 0x920a,
  pixelX: 0xa002,
  pixelY: 0xa003,
  focalLength35: 0xa405,
  lensModel: 0xa434,
};

/** Bytes per TIFF field type. Types not listed are skipped rather than guessed. */
const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

/**
 * Walk the JPEG segments to the APP1 "Exif" block and return the TIFF header offset.
 * Returns null for anything that is not a JPEG carrying EXIF (PNG, HEIC, stripped JPEG).
 */
function findTiffStart(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null; // not SOI

  let offset = 2;
  while (offset + 4 <= buf.length) {
    if (buf[offset] !== 0xff) return null; // desynchronised; stop rather than scan blindly
    const marker = buf[offset + 1];
    // Standalone markers carry no length field.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    if (marker === 0xda || marker === 0xd9) return null; // start of scan / end: no EXIF ahead
    const length = buf.readUInt16BE(offset + 2);
    if (length < 2) return null;
    const segmentStart = offset + 4;
    if (marker === 0xe1 && buf.toString('latin1', segmentStart, segmentStart + 6) === 'Exif\0\0') {
      return segmentStart + 6;
    }
    offset += 2 + length;
  }
  return null;
}

/** Read one IFD. Returns { tags: Map, next: number } with offsets relative to the TIFF start. */
function readIfd(buf, tiffStart, ifdOffset, little) {
  const tags = new Map();
  const base = tiffStart + ifdOffset;
  if (base + 2 > buf.length) return { tags, next: 0 };

  const count = little ? buf.readUInt16LE(base) : buf.readUInt16BE(base);
  for (let i = 0; i < count; i++) {
    const entry = base + 2 + i * 12;
    if (entry + 12 > buf.length) break;
    const tag = little ? buf.readUInt16LE(entry) : buf.readUInt16BE(entry);
    const type = little ? buf.readUInt16LE(entry + 2) : buf.readUInt16BE(entry + 2);
    const num = little ? buf.readUInt32LE(entry + 4) : buf.readUInt32BE(entry + 4);
    const size = TYPE_SIZE[type];
    if (!size) continue;

    // Values of 4 bytes or fewer sit inline in the entry; longer ones point elsewhere.
    const valueOffset = num * size <= 4
      ? entry + 8
      : tiffStart + (little ? buf.readUInt32LE(entry + 8) : buf.readUInt32BE(entry + 8));

    tags.set(tag, { type, count: num, at: valueOffset, little });
  }

  const nextAt = base + 2 + count * 12;
  const next = nextAt + 4 <= buf.length
    ? (little ? buf.readUInt32LE(nextAt) : buf.readUInt32BE(nextAt))
    : 0;
  return { tags, next };
}

/** Decode a tag entry to a string / number / array of numbers. */
function value(buf, entry) {
  const { type, count, at, little } = entry;
  if (at < 0 || at > buf.length) return null;

  if (type === 2) { // ASCII
    const end = Math.min(at + count, buf.length);
    return buf.toString('latin1', at, end).replace(/\0+$/, '').trim();
  }
  if (type === 5 || type === 10) { // RATIONAL / SRATIONAL
    if (at + 8 > buf.length) return null;
    const read = little ? 'readUInt32LE' : 'readUInt32BE';
    const n = buf[read](at);
    const d = buf[read](at + 4);
    if (!d) return null;
    return type === 10 ? n / d : n / d;
  }
  // Integer types: collect up to `count` values, return a scalar when there is only one.
  const out = [];
  for (let i = 0; i < count; i++) {
    const p = at + i * TYPE_SIZE[type];
    if (p + TYPE_SIZE[type] > buf.length) break;
    if (type === 1 || type === 7) out.push(buf[p]);
    else if (type === 3) out.push(little ? buf.readUInt16LE(p) : buf.readUInt16BE(p));
    else if (type === 4) out.push(little ? buf.readUInt32LE(p) : buf.readUInt32BE(p));
    else if (type === 9) out.push(little ? buf.readInt32LE(p) : buf.readInt32BE(p));
  }
  if (!out.length) return null;
  return out.length === 1 ? out[0] : out;
}

/**
 * Read the photograph's capture metadata.
 *
 * @param {Buffer} buf
 * @returns {{make:string|null, model:string|null, lens:string|null, focalLength:number|null,
 *   focalLength35:number|null, fNumber:number|null, exposureTime:number|null, iso:number|null,
 *   takenAt:string|null, orientation:number|null, pixelWidth:number|null,
 *   pixelHeight:number|null} | null} null when the file carries no readable EXIF.
 */
export function readExif(buf) {
  const tiffStart = findTiffStart(buf);
  if (tiffStart === null || tiffStart + 8 > buf.length) return null;

  const byteOrder = buf.toString('latin1', tiffStart, tiffStart + 2);
  if (byteOrder !== 'II' && byteOrder !== 'MM') return null;
  const little = byteOrder === 'II';

  const read16 = little ? 'readUInt16LE' : 'readUInt16BE';
  if (buf[read16](tiffStart + 2) !== 0x002a) return null;

  const ifd0Offset = little ? buf.readUInt32LE(tiffStart + 4) : buf.readUInt32BE(tiffStart + 4);
  const ifd0 = readIfd(buf, tiffStart, ifd0Offset, little);

  // The capture tags live in the Exif sub-IFD, reached through a pointer in IFD0.
  let exif = { tags: new Map() };
  const pointer = ifd0.tags.get(TAGS.exifIfd);
  if (pointer) {
    const offset = value(buf, pointer);
    if (typeof offset === 'number') exif = readIfd(buf, tiffStart, offset, little);
  }

  const get = (tag) => {
    const entry = ifd0.tags.get(tag) ?? exif.tags.get(tag);
    return entry ? value(buf, entry) : null;
  };

  const num = (tag) => {
    const v = get(tag);
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  };

  const out = {
    make: get(TAGS.make) || null,
    model: get(TAGS.model) || null,
    lens: get(TAGS.lensModel) || null,
    focalLength: num(TAGS.focalLength),
    focalLength35: num(TAGS.focalLength35),
    fNumber: num(TAGS.fNumber),
    exposureTime: num(TAGS.exposureTime),
    iso: num(TAGS.isoSpeed),
    takenAt: get(TAGS.dateTimeOriginal) || null,
    editedAt: get(TAGS.dateTime) || null,
    digitizedAt: get(TAGS.dateTimeDigitized) || null,
    orientation: num(TAGS.orientation),
    pixelWidth: num(TAGS.pixelX),
    pixelHeight: num(TAGS.pixelY),
  };

  // A file with a TIFF header but none of these values is not worth treating as EXIF.
  const found = Object.values(out).some((v) => v !== null);
  return found ? out : null;
}

/* ── display formatting ─────────────────────────────────────────────────────
   The gallery shows human strings ("f/2.8", "1/250 s", "35 mm"), and the rules for
   turning a float into those are the same everywhere, so they live here rather than in
   three call sites.
   ──────────────────────────────────────────────────────────────────────────── */

/** 0.004 → "1/250 s"; 2.5 → "2.5 s". */
export function formatShutter(seconds) {
  if (typeof seconds !== 'number' || !(seconds > 0)) return null;
  if (seconds >= 1) return `${Number(seconds.toFixed(1))} s`;
  const denom = Math.round(1 / seconds);
  return `1/${denom} s`;
}

/** 2.8 → "f/2.8"; 5.6 → "f/5.6". */
export function formatAperture(f) {
  if (typeof f !== 'number' || !(f > 0)) return null;
  return `f/${Number(f.toFixed(1))}`;
}

/** 135 → "135 mm". */
export function formatFocal(mm) {
  if (typeof mm !== 'number' || !(mm > 0)) return null;
  return `${Number(mm.toFixed(1))} mm`;
}

/** "2026:12:03 16:00:55" → "2026-12-03". EXIF uses colons in the date part. */
export function formatDate(exifDate) {
  if (typeof exifDate !== 'string') return null;
  const m = exifDate.match(/^(\d{4}):(\d{2}):(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** "SONY" + "ILCE-6700" → "Sony ILCE-6700": brands shout in EXIF, and nobody searches for SONY. */
export function formatCamera(make, model) {
  if (!model) return null;
  const brand = make ? make.charAt(0) + make.slice(1).toLowerCase() : '';
  // The model often already starts with the brand; do not say it twice.
  return brand && !model.toLowerCase().startsWith(brand.toLowerCase())
    ? `${brand} ${model}`
    : model;
}
