// Drives the built web app against the fake server into each scene and saves its raw screenshot.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import { chromium } from 'playwright-core';

import { CONVERSATION_ID, LANGUAGES } from './fixtures.mjs';

export const SCENES = ['chat', 'board', 'preview', 'squad', 'remote', 'agents'];

const VIEWPORT = { width: 1600, height: 900 };
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const ROUTES = {
  chat: `/c/${CONVERSATION_ID}`,
  board: `/c/${CONVERSATION_ID}/tasks`,
  preview: `/c/${CONVERSATION_ID}/preview`,
  squad: `/c/${CONVERSATION_ID}/squad`,
  remote: '/settings/network',
  agents: '/settings/agents',
};

async function ready(page, scene) {
  await page.waitForLoadState('networkidle');
  if (scene === 'remote') {
    await page.getByRole('button', { name: /QR/i }).first().click();
    await page.locator('main svg[viewBox], main canvas').last().evaluate(node => node.scrollIntoView({ block: 'center' }));
  }
  if (scene === 'board') {
    await page.getByText('Kanban', { exact: true }).first().click();
  }
  if (scene === 'squad') {
    await page.locator('header:has(.squad-live-dot) button').last().click();
  }
  if (scene === 'preview') {
    await page.frameLocator('iframe[title]').first().locator('h1').waitFor({ timeout: 15_000 });
  }
  await page.waitForTimeout(1500);
}

/** Saves `<outDir>/<scene>.png` (3200x1800) for every scene in `lang`. */
export async function captureScenes({ origin, lang, outDir }) {
  await mkdir(outDir, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 2,
      locale: LANGUAGES[lang].locale,
      colorScheme: 'dark',
    });
    await context.addInitScript(({ language }) => {
      localStorage.setItem('arc.accessToken', 'demo-token');
      localStorage.setItem('arc.language', language);
      localStorage.setItem('arc.theme', 'dark');
      localStorage.setItem('arc.firstRunDismissed', 'true');
    }, { language: lang });
    const files = {};
    for (const scene of SCENES) {
      const page = await context.newPage();
      page.on('console', message => message.type() === 'warning' && console.warn(`[${scene}]`, message.text()));
      await page.goto(`${origin}${ROUTES[scene]}`);
      await ready(page, scene);
      files[scene] = join(outDir, `${scene}.png`);
      await page.screenshot({ path: files[scene] });
      await page.close();
    }
    return files;
  } finally {
    await browser.close();
  }
}
