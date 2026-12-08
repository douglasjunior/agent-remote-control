// Generates the Microsoft Store listing images into packages/desktop/store/images/<language>/.
// Usage: pnpm --filter @agent-remote-control/desktop store:images [en pt es]
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { captureScenes, SCENES } from './capture.mjs';
import { composeLogos, composeScreenshots } from './compose.mjs';
import { startFakeServer } from './fake-server.mjs';
import { LANGUAGES } from './fixtures.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../../../..');
const WEB_ROOT = join(ROOT, 'packages/web/dist');
const IMAGES = resolve(HERE, '../images');

if (!existsSync(join(WEB_ROOT, 'index.html'))) {
  const build = spawnSync('pnpm', ['--filter', '@agent-remote-control/web', 'build'], { cwd: ROOT, stdio: 'inherit' });
  if (build.status !== 0) {
    process.exit(build.status ?? 1);
  }
}

const requested = process.argv.slice(2);
const languages = requested.length > 0 ? requested : Object.keys(LANGUAGES);
const rawRoot = await mkdtemp(join(tmpdir(), 'arc-store-'));
try {
  for (const lang of languages) {
    const outDir = join(IMAGES, LANGUAGES[lang].dir);
    const server = await startFakeServer({ lang, webRoot: WEB_ROOT });
    try {
      const rawFiles = await captureScenes({ origin: server.origin, lang, outDir: join(rawRoot, lang) });
      await composeScreenshots({ lang, rawFiles, scenes: SCENES, outDir });
      await composeLogos({ lang, rawFiles, outDir });
      console.log(`${LANGUAGES[lang].dir}: done`);
    } finally {
      await server.close();
    }
  }
} finally {
  await rm(rawRoot, { recursive: true, force: true });
}
