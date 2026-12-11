import { defineConfig } from 'vite';

// `npm run build:demo` genera ../demo: la app con la API simulada, lista para GitHub Pages.
export default defineConfig(({ mode }) => ({
  server: { proxy: { '/api': 'http://127.0.0.1:8000' } },
  preview: { proxy: { '/api': 'http://127.0.0.1:8000' } },
  ...(mode === 'demo' && {
    base: './',
    build: { outDir: '../demo', emptyOutDir: true, rollupOptions: { input: 'demo.html' } },
  }),
}));
