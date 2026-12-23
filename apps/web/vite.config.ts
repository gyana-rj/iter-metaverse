import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: { '/ws': { target: 'ws://localhost:8787', ws: true } } },
  build: { chunkSizeWarningLimit: 1500 }, // three.js is one big module
});
