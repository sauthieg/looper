import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so the build works from a sub-path (GitHub Pages).
  base: './',
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
