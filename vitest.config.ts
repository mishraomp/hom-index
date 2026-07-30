import { defineConfig } from 'vitest/config';

// All test files share one live Postgres `items` table (no mocks, per project
// convention) — running files in parallel races their DELETE/INSERT against
// each other, so file-level parallelism is off.
export default defineConfig({
  test: {
    fileParallelism: false,
    include: ['src/**/*.test.ts'],
  },
});
