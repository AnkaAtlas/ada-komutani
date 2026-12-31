import { defineConfig } from 'vite';

// Gelistirme: `npm run server` (3000) + `npm run dev` (5173). Uretimde sunucu client/dist'i kendisi yayinlar.
export default defineConfig({
  root: 'client',
  publicDir: 'public',
  server: {
    port: 5173,
    strictPort: false,
    fs: { allow: ['..'] },
    proxy: {
      '/api': 'http://localhost:3000',
      '/health': 'http://localhost:3000',
      '/ws': { target: 'ws://localhost:3000', ws: true },
    },
  },
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1500 },
});
