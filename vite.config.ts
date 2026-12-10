import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1600 },
  // public/agent/tests use node:test (the agentify-website kit); they run with `npm run test:agent`.
  test: { exclude: [...configDefaults.exclude, 'public/**', 'dist/**'] },
})
