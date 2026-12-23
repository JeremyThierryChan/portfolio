/**
 * Merge the animated site into the legacy site's output.
 *
 * Layout on the deploy:
 *   /            → the legacy Vue site (base /portfolio/)
 *   /archive/    → the animated Astro site (base /portfolio/archive/)
 *
 * The two are SEPARATE BUILDS with their own toolchains, and neither knows about the other.
 * They are combined here, at the very end, so that:
 *   - the two never share a build step that could let one toolchain transform the other;
 *   - a failure in either build leaves the deploy incomplete rather than half-published.
 *
 * This script used to do the opposite — copy the legacy build into the new one's dist/ — and
 * was inverted when the owner asked to put the legacy site back at the root.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const LEGACY_SITE = resolve(ROOT, 'dist');
const ANIMATED = resolve(ROOT, 'dist-animated');
const TARGET = resolve(LEGACY_SITE, 'archive');

function fail(message) {
  console.error(`\n  ✗ ${message}\n`);
  process.exit(1);
}

const requireDir = (dir, buildCmd) => {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) fail(`${dir} is missing — run: ${buildCmd}`);
  if (!existsSync(resolve(dir, 'index.html'))) fail(`${dir}/index.html is missing — run: ${buildCmd}`);
};

requireDir(LEGACY_SITE, 'npm run build:legacy');
requireDir(ANIMATED, 'npm run build');

// Replaced wholesale, never merged: a file left over from a previous archive build would
// ship forever otherwise.
rmSync(TARGET, { recursive: true, force: true });
mkdirSync(TARGET, { recursive: true });
cpSync(ANIMATED, TARGET, { recursive: true });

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

console.log(`\nmerged animated site → dist/archive`);
console.log(`  root site : ${mb(size(LEGACY_SITE))}`);
console.log(`  animated  : ${mb(size(TARGET))}`);
console.log(`  combined  : ${mb(size(LEGACY_SITE))}\n`);

// The one invariant worth asserting: both entry points are reachable at their real URLs.
for (const [label, path] of [['/', resolve(LEGACY_SITE, 'index.html')], ['/archive/', resolve(TARGET, 'index.html')]]) {
  if (!existsSync(path)) fail(`${label} has no index.html after the merge`);
  console.log(`  ✓ ${label} → ${path.replace(ROOT + '/', '')}`);
}
