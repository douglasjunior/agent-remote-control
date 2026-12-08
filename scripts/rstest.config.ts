import { defineConfig } from '@rstest/core';


export default defineConfig({
  name: 'scripts',
  globals: true,
  include: ['lib/**/*.spec.ts'],
  testEnvironment: 'node',
});
