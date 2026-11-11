import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/{unit,api,security}/**/*.test.js'],
    environment: 'node',
    // Each test file gets its own process, in-memory database and data directory
    // (see tests/setup/env.js), so files can run in parallel without sharing state.
    pool: 'forks',
    isolate: true,
    // Every API file boots its own PGlite (Postgres compiled to WASM). Compiling several
    // at once exhausts V8's compiler memory, so keep the number of parallel files low.
    maxWorkers: 2,
    setupFiles: ['tests/setup/env.js'],
    // Booting the app runs migrations and seeds demo PDFs, which takes a few seconds.
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // Tests inside one file share state (a seeded database) and run in order.
    sequence: { concurrent: false },
    coverage: {
      provider: 'v8',
      include: ['server/**/*.js'],
      exclude: ['server/scripts/**', 'server/db/migrations/**']
    }
  }
});
