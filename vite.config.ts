/// <reference types="vitest/config" />
import { defineConfig } from 'vite'

export default defineConfig({
  server: { port: 5178, strictPort: true, watch: { ignored: ['**/.claude/**'] } },
  worker: { format: 'es' },
  test: {
    environment: 'node',
    exclude: ['**/node_modules/**', '.claude/**'],
  },
})
