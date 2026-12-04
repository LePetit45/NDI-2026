// Tests: the server suites (server/**/*.test.ts) run with Vitest.
// Coverage (npm run coverage, or the challenge's CI adding --coverage) measures all the shipped code:
// server/ and src/, nothing excluded.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['server/**/*.test.ts', 'src/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['server/**/*.ts', 'src/**/*.ts'],
      reporter: ['text-summary', 'lcov'],
    },
  },
});
