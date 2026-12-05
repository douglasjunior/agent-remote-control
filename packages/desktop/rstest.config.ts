import { defineConfig } from '@rstest/core';


export default defineConfig({
  name: 'desktop',
  pool: { maxWorkers: process.env.CI === 'true' ? '100%' : '50%' },
  globals: true,
  include: ['src/**/*.spec.ts', 'scripts/**/*.spec.ts'],
  testEnvironment: 'node',
  resolve: {
    conditionNames: ['source', '...'],
  },
});
