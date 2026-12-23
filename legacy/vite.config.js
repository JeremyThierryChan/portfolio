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
   * BACK AT THE ROOT. The 3D rebuild has been moved to /portfolio/archive/ and this app
   * serves /portfolio/ again — the owner's call, and the right shape: the site people know
   * stays where it was, and the experiment lives at a URL you have to choose to open.
   *
   * Both the asset base and the router base move together; the router reads
   * import.meta.env.BASE_URL, so it follows this on its own.
   *
   * `publicDir` points at the repository's shared public/ so this build carries its own
   * copy of the photographs. Nothing is duplicated in git: the merge happens in dist/,
   * which is disposable.
   */
  base: '/portfolio/',
  publicDir: '../public',
  build: {
    outDir: '../dist',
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
