import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 60_000,
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      // server.ts reads the environment and starts listening; the CI smoke test and the Docker job run it.
      exclude: ['src/server.ts'],
      reporter: ['text-summary', 'lcov'],
      // Ratchet: raise these when coverage improves; never lower them.
      thresholds: { statements: 85, branches: 76, functions: 90, lines: 89 },
    },
  },
});
