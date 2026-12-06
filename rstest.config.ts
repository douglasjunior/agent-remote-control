import { defineConfig } from '@rstest/core';


export default defineConfig({
  projects: ['packages/*', 'scripts'],
  pool: { maxWorkers: process.env.CI === 'true' ? '100%' : '50%' },
  coverage: {
    provider: 'v8',
    // Coverage measures production code. It runs from the root, which reads only this list, matched against each
    // file's path inside its project.
    exclude: ['**/*.spec.{ts,tsx}', 'src/**/testing/**', 'src/components/ui/**', 'src/main.tsx', 'src/test/**'],
    thresholds: { lines: 100, statements: 100, functions: 100 },
  },
});
