import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 600,
    rollupOptions: { output: { manualChunks: { charts: ['recharts'], validation: ['zod'] } } },
  },
  server: {
    host: '0.0.0.0',
    allowedHosts: true,
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${process.env.FOCUS365_API_PORT || 4318}`,
        changeOrigin: false,
      },
    },
  },
});
