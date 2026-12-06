import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { pluginTailwindcss } from '@rsbuild/plugin-tailwindcss';


/** Only the tests build this package; the entries build its sources with their own configuration. */
export default defineConfig({
  plugins: [pluginReact(), pluginTailwindcss()],
  resolve: {
    conditionNames: ['source', '...'],
  },
});
