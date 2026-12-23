// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

/**
 * The animated site is an ARCHIVE now: it builds to /portfolio/archive/ and its output is
 * merged into the legacy site's dist/ after both builds finish (scripts/merge-archive.mjs).
 * Astro knows nothing about the root site, on purpose — the two builds stay independent and
 * either one failing leaves the deploy incomplete rather than half-published.
 */
export default defineConfig({
  site: 'https://jeremythierrychan.github.io',
  base: '/portfolio/archive/',
  outDir: './dist-animated',
  // `three` ships ESM with browser-only side effects; the default SSR pass would choke on it.
  // The experience is `client:only`, so there is nothing to server-render anyway.
  vite: {
    ssr: {
      noExternal: ['three', '@react-three/fiber', '@react-three/drei'],
    },
  },
  integrations: [react()],
});
