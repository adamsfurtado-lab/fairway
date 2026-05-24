import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Rules-engine and lib unit tests — UI tests will get their own config later.
    include: ['src/lib/rules/**/*.test.ts', 'src/lib/__tests__/**/*.test.ts'],
    environment: 'node',
    globals: false,
  },
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname,
    },
  },
});
