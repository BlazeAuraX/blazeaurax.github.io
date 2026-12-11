import { defineConfig } from 'vite';

// `npm run build:demo` genera ../demo: la app con la API simulada, lista para GitHub Pages.
export default defineConfig(({ mode }) => ({
  esbuild: { jsx: 'automatic' },
  server: { proxy: { '/api': 'http://127.0.0.1:8003' } },
  preview: { proxy: { '/api': 'http://127.0.0.1:8003' } },
  ...(mode === 'demo' && {
    base: './',
    build: { outDir: '../demo', emptyOutDir: true, rollupOptions: { input: 'demo.html' } },
  }),
}));
