import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [svelte()],
  // Relative paths, so the built site works from any folder on any host
  // (GitHub Pages, cPanel public_html, or inside the phone apps).
  base: './',
  // MapLibre alone is about 1 MB; that is expected for a map app.
  build: { chunkSizeWarningLimit: 1600 },
})
