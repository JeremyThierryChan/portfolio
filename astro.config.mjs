// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

/**
 * The new site owns /portfolio/; the archived Vue build is merged into /portfolio/archive/
 * AFTER this build finishes (scripts/merge-archive.mjs). Astro knows nothing about it, which
 * is intentional: the archive must stay a frozen artifact, not something the new toolchain
 * can transform by accident.
 */
export default defineConfig({
  site: 'https://jeremythierrychan.github.io',
  base: '/portfolio/',
  outDir: './dist',
  // `three` ships ESM with browser-only side effects; the default SSR pass would choke on it.
  // The experience is `client:only`, so there is nothing to server-render anyway.
  vite: {
    ssr: {
      noExternal: ['three', '@react-three/fiber', '@react-three/drei'],
    },
  },
  integrations: [react()],
});
