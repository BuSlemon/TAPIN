/// <reference types="vitest" />
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8787', changeOrigin: true },
      '/ws': { target: 'ws://127.0.0.1:8787', ws: true }
    }
  },
  build: { outDir: 'dist', emptyOutDir: true },
  test: {
    // 业务/契约测试保持 node 环境；仅组件测试使用 jsdom，避免影响既有 10 个测试文件。
    environment: 'node',
    environmentMatchGlobs: [['**/*.test.tsx', 'jsdom']],
    include: ['src/**/*.test.{ts,tsx}'],
    restoreMocks: true
  }
});
