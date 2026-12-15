import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    // jsdom route tests render the full app and can exceed the 5s default when
    // the suite runs in parallel on a busy machine.
    testTimeout: 15000
  }
});
