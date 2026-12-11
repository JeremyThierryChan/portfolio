import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'
import { copyFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * GitHub Pages SPA fallback.
 *
 * This app uses `createWebHistory`, so `/portfolio/about` is a client-side route with
 * no file behind it. GitHub Pages is static hosting: it looks for `about/index.html`,
 * does not find it, and returns **its own** 404 page — the router's catch-all never
 * runs. So every route except `/` would 404 on a refresh, a shared link, or a
 * bookmark, while working perfectly in dev (Vite's dev server does the rewrite).
 *
 * Copying the built `index.html` to `404.html` is the standard fix: GitHub Pages
 * serves `404.html` for any unmatched path, that file boots the same bundle, and the
 * router then resolves the path and renders the real page — or its own NotFound page
 * for a genuinely bad URL.
 *
 * Asset URLs are absolute (`/portfolio/assets/…`) because of `base`, so the copy
 * loads the identical bundle without rewriting anything.
 */
function ghPagesSpaFallback() {
  // Follow the configured output rather than assuming `./dist`. The archived copy builds
  // to `../dist-archive` so it can be merged under /portfolio/archive/, and the hardcoded
  // path broke exactly once — on the first archive build — with ENOENT.
  let outDir = 'dist'
  return {
    name: 'gh-pages-spa-fallback',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      copyFileSync(resolve(outDir, 'index.html'), resolve(outDir, '404.html'))
    },
  }
}

export default defineConfig({
  plugins: [vue(), ghPagesSpaFallback()],
  /*
   * ARCHIVED COPY. This app now builds to /portfolio/archive/ — it is the frozen previous
   * version of the site, kept reachable rather than deleted. Both the asset base and the
   * router history base must move together; the router base is hardcoded (see
   * src/router/index.js), so it is changed in its own commit-adjacent edit.
   *
   * `publicDir` points at the repository's shared public/ so the archive carries its own
   * copy of the photographs at build time. Nothing is duplicated in git: the merge happens
   * in dist/, which is disposable.
   */
  base: '/portfolio/archive/',
  publicDir: '../public',
  build: {
    outDir: '../dist-archive',
    emptyOutDir: true,
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    include: ['vue', 'vue-router', 'vue-i18n'],
    holdUntilCrawlEnd: false,
  },
  server: {
    host: 'localhost',
  },
})
