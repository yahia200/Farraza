import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Unit tests of the setup and the helpers. The Playwright tests are in tests/ and run through `pnpm e2e`.
    include: ['{setup,support}/**/*.test.ts'],
  },
});
