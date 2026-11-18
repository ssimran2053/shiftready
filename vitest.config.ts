import { defineConfig } from 'vitest/config';
import path from 'node:path';

// Two projects (Sim, Nov 18, 2026; KNOWN_ISSUES C33). Unit test files run in parallel, as before.
// Database test files run one file at a time: together they could hold more connections than the local
// Postgres allows, and the 70-way race in tests/db/guest-access.test.ts needs 72 free of its 100.
// Only the scheduling of files changes. Inside a file, tests still open their own pools and still
// send concurrent requests.
export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname) } },
  test: {
    environment: 'node',
    projects: [
      { extends: true, test: { name: 'unit', include: ['tests/unit/**/*.test.ts'] } },
      { extends: true, test: { name: 'db', include: ['tests/db/**/*.test.ts'], fileParallelism: false } },
    ],
  },
});
