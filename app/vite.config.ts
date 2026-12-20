import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [svelte()],
  // Relative paths, so the built site works from any folder on any host
  // (GitHub Pages, cPanel public_html, or inside the phone apps).
  base: './',
  // MapLibre alone is about 1 MB; that is expected for a map app.
  build: {
    chunkSizeWarningLimit: 1600,
    // Older phone and tablet web views (e.g. Amazon Fire): keep CSS and JavaScript they can read.
    // Android 10/11 phones whose web view is not updated run Chrome as old as about 83.
    target: ['chrome83', 'safari15', 'firefox90'],
    cssTarget: ['chrome83', 'safari15'],
  },
})
