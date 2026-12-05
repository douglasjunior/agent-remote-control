import { withRsbuildConfig } from '@rstest/adapter-rsbuild';
import { defineConfig } from '@rstest/core';


export default defineConfig({
  extends: withRsbuildConfig({ cwd: import.meta.dirname }),
  name: 'web',
  globals: true,
  include: ['src/**/*.spec.{ts,tsx}'],
  testEnvironment: 'jsdom',
  coverage: {
    exclude: ['src/main.tsx', 'src/**/*.spec.{ts,tsx}'],
  },
});
