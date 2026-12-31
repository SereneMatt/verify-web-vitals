import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // Each CLI test launches Chromium for at least one benchmark run and one evidence run.
    testTimeout: 120_000
  }
});
