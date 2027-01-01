import { defineConfig } from 'vite';
import { relayPlugin } from './server/vitePlugin.ts';

export default defineConfig({
  base: './',
  plugins: [relayPlugin()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  server: { port: 5173 },
  preview: { port: 4173 },
});
