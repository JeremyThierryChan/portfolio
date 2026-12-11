/**
 * Merge the archived site into the new one's output.
 *
 * The archive is a SEPARATE BUILD with its own base (/portfolio/archive/), produced by
 * `cd legacy && npx vite build`. Nothing about it is known to Astro, on purpose: the archive
 * must stay a frozen artifact that the new toolchain cannot transform by accident.
 *
 * The two outputs are combined here, at the very end, so that:
 *   - the archive's own copy of the photographs lives only in dist/, never twice in git;
 *   - a failure in either build leaves the deploy incomplete rather than half-published.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const NEW_SITE = resolve(ROOT, 'dist');
const ARCHIVE = resolve(ROOT, 'dist-archive');
const TARGET = resolve(NEW_SITE, 'archive');

function fail(message) {
  console.error(`\n  ✗ ${message}\n`);
  process.exit(1);
}

const requireDir = (dir, buildCmd) => {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) fail(`${dir} is missing — run: ${buildCmd}`);
  if (!existsSync(resolve(dir, 'index.html'))) fail(`${dir}/index.html is missing — run: ${buildCmd}`);
};

requireDir(NEW_SITE, 'npm run build');
requireDir(ARCHIVE, 'npm run build:archive');

// Replaced wholesale, never merged: a file left over from a previous archive build would
// ship forever otherwise, and the archive is meant to be a frozen snapshot.
rmSync(TARGET, { recursive: true, force: true });
mkdirSync(TARGET, { recursive: true });
cpSync(ARCHIVE, TARGET, { recursive: true });

/** Rough byte size of a directory tree, for the summary. */
function size(dir) {
  let total = 0;
  for (const entry of readdirSync(dir)) {
    const full = resolve(dir, entry);
    const stat = statSync(full);
    total += stat.isDirectory() ? size(full) : stat.size;
  }
  return total;
}

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

console.log(`\nmerged archive → dist/archive`);
console.log(`  new site : ${mb(size(NEW_SITE))}`);
console.log(`  archive  : ${mb(size(TARGET))}`);
console.log(`  combined : ${mb(size(NEW_SITE))}\n`);

// The one invariant worth asserting: both entry points are reachable at their real URLs.
for (const [label, path] of [['/', resolve(NEW_SITE, 'index.html')], ['/archive/', resolve(TARGET, 'index.html')]]) {
  if (!existsSync(path)) fail(`${label} has no index.html after the merge`);
  console.log(`  ✓ ${label} → ${path.replace(ROOT + '/', '')}`);
}
