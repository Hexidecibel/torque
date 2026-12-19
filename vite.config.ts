import { defineConfig } from 'vite'
import { configDefaults } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import path from 'node:path'

// npm run dev runs the API next to Vite; Vite proxies /api to it.
const API_PORT = process.env.PORT || '3000'

export default defineConfig({
  root: 'src/client',
  publicDir: path.resolve(import.meta.dirname, 'src/client/public'),
  plugins: [vue()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
  server: {
    host: '127.0.0.1',
    port: Number(process.env.VITE_PORT || 5173),
    proxy: { '/api': { target: `http://127.0.0.1:${API_PORT}`, changeOrigin: false } },
  },
  build: {
    outDir: path.resolve(import.meta.dirname, 'dist/public'),
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
    assetsInlineLimit: 0,
  },
  test: {
    root: '.',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    exclude: [...configDefaults.exclude, 'release/**', 'release.new/**', 'release.old/**'],
  },
})
