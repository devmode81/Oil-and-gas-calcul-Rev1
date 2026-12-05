// Audit console only. Separate from the app's own vite.config.ts, which is untouched; nothing here is published.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: here,
  plugins: [react()],
  server: { port: 4180, strictPort: true, fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] } },
  preview: { port: 4180, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true },
});
