import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173, strictPort: true, host: '127.0.0.1' },
  preview: { port: 4173, strictPort: true, host: '127.0.0.1' },
  build: {
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three/')) return 'three';
          if (id.includes('@react-three') || id.includes('three-stdlib') || id.includes('troika')) return 'r3f';
          if (id.includes('@supabase')) return 'supabase';
        },
      },
    },
  },
  test: { environment: 'node', include: ['tests/unit/**/*.test.ts', 'tests/rls/**/*.test.ts'], testTimeout: 60000 },
} as Parameters<typeof defineConfig>[0]);
