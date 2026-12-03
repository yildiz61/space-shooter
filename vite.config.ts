import { defineConfig } from 'vite';

// Relative base so the build works on GitHub Pages under /<repo>/ as well as locally.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/phaser')) return 'phaser';
          if (id.includes('node_modules/tone')) return 'tone';
          return undefined;
        },
      },
    },
  },
  server: { host: true, port: 5173 },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
} as never);
