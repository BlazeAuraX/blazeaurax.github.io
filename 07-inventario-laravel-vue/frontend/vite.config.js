import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// `npm run build:demo` genera ../demo: la app con la API simulada, lista para GitHub Pages.
export default defineConfig(({ mode }) => ({
  plugins: [vue()],
  server: { proxy: { '/api': 'http://127.0.0.1:8001' } },
  preview: { proxy: { '/api': 'http://127.0.0.1:8001' } },
  ...(mode === 'demo' && {
    base: './',
    build: { outDir: '../demo', emptyOutDir: true, rollupOptions: { input: 'demo.html' } },
  }),
}));
