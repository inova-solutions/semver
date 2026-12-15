import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  cacheDir: '../../node_modules/.vite/packages/semver',
  test: {
    name: 'semver',
    environment: 'node',
    include: ['{lib,cli}/**/*.spec.ts'],
    // the tests change the working directory with `process.chdir`, which only works in child processes
    pool: 'forks',
    // most tests create real git repositories, which can be slow (especially on Windows)
    testTimeout: 60000,
    hookTimeout: 60000,
    reporters: ['default'],
    coverage: {
      provider: 'v8',
      reportsDirectory: '../../coverage/packages/semver',
      include: ['{lib,cli}/**/*.ts'],
      exclude: ['**/*.spec.ts', 'lib/test/**'],
    },
  },
});
