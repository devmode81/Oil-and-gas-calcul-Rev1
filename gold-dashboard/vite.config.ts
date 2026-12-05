import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// One JS file and one CSS file, so the permanent shell page can load any build from storage.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    cssCodeSplit: false,
    sourcemap: false,
    target: 'es2020',
    rollupOptions: {
      output: { inlineDynamicImports: true, entryFileNames: 'app.js', assetFileNames: 'app.[ext]' },
    },
  },
});
