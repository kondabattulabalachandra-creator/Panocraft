import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const API_TARGET = process.env.PANOCRAFT_API_URL || 'http://127.0.0.1:8787';

/**
 * Development proxy: the browser stays on the Vite origin and Vite forwards API,
 * hosted-viewer, embed and Pannellum requests to the Panocraft server.
 * `changeOrigin` stays false so the backend sees the browser's Host (and builds
 * matching absolute links).
 */
const backendProxy = {
  target: API_TARGET,
  changeOrigin: false,
} as const;

export default defineConfig({
  plugins: [react()],
  base: '/Panocraft/',
  server: {
    allowedHosts: ['.sg2.manus.computer'],
    proxy: {
      '/api': backendProxy,
      '/t': backendProxy,
      '/embed': backendProxy,
      '/pannellum': backendProxy,
    },
  },
  preview: {
    proxy: {
      '/api': backendProxy,
      '/t': backendProxy,
      '/embed': backendProxy,
      '/pannellum': backendProxy,
    },
  },
  build: { outDir: 'dist', sourcemap: false },
});
