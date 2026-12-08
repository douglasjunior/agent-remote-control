import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { pluginTailwindcss } from '@rsbuild/plugin-tailwindcss';

import { rendererContentSecurityPolicy } from './src/windows/content-security-policy.js';


/** The port of the renderer's dev server, which `pnpm dev:desktop` points the window at. */
const DEV_RENDERER_PORT = Number(process.env.ARC_DEV_RENDERER_PORT ?? 5174);

/** The renderer: the web app of `packages/web-app` in the window, built into `dist/renderer`. */
export default defineConfig({
  plugins: [pluginReact(), pluginTailwindcss()],
  source: {
    // The app is a workspace package outside this one, which Rsbuild compiles only when it is listed.
    include: [/web-app[\\/]src/],
    entry: { index: './src/renderer/main.tsx' },
  },
  resolve: {
    conditionNames: ['source', '...'],
  },
  // Compiled on demand, a dynamic import (React Grab) rebuilds while the window loads the page, and the hot update it
  // sends can reload the page, which aborts the window's first load.
  dev: { lazyCompilation: false },
  html: { template: './src/renderer/index.html' },
  server: {
    host: '127.0.0.1',
    port: DEV_RENDERER_PORT,
    strictPort: true,
    headers: { 'Content-Security-Policy': rendererContentSecurityPolicy(true) },
    // The web app's public files: the theme script, a file since the policy allows no inline script.
    publicDir: { name: '../web-app/public' },
  },
  output: { distPath: { root: 'dist/renderer' } },
});
