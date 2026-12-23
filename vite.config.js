import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: { port: 5199, strictPort: false },
  test: { include: ['tests/**/*.test.js'] },
});
