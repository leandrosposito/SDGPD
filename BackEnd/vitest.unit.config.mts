import { defineConfig } from 'vitest/config'

export default defineConfig({
  ssr: { resolve: { conditions: ['sdgpd-source', 'module', 'node', 'development|production'] } },
  test: {
    include: ['test/unit/**/*.test.ts'],
    testTimeout: 30_000,
  },
})
