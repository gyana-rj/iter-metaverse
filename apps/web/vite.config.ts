import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { readdirSync } from 'node:fs';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Which recordings are there, so that the page never asks for one that is not. Restart after adding one.
  define: { __WOODS_AUDIO__: JSON.stringify(readdirSync(new URL('public/audio/woods/', import.meta.url)).filter((f) => /\.(mp3|ogg|m4a|wav)$/.test(f))) },
  server: { proxy: { '/ws': { target: 'ws://localhost:8787', ws: true } } },
  build: { chunkSizeWarningLimit: 1500 }, // three.js is one big module
});
