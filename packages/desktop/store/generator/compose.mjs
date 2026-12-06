// Composes the Store images from the raw interface screenshots and the brand mark, with headless Chrome.
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright-core';

import { textsOf } from './fixtures.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const MARK = join(HERE, '../../branding/arc.svg');

const BASE_CSS = `
  *{box-sizing:border-box;margin:0}
  html,body{width:100%;height:100%;overflow:hidden}
  body{position:relative;font-family:-apple-system,'SF Pro Display','Segoe UI',Helvetica,Arial,sans-serif;color:#f4faf9;
    background:radial-gradient(60% 70% at 15% 0%,rgba(52,198,186,.30),transparent 70%),radial-gradient(50% 60% at 100% 100%,rgba(247,184,61,.20),transparent 70%),linear-gradient(160deg,#0b1f1e 0%,#090b0c 70%)}
`;

const png = async path => `data:image/png;base64,${(await readFile(path)).toString('base64')}`;

async function render(browser, { html, width, height, scale = 1, out }) {
  await mkdir(dirname(out), { recursive: true });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  await page.setContent(html, { waitUntil: 'load' });
  await page.screenshot({ path: out, omitBackground: false });
  await page.close();
}

function screenshotHtml(image, [title, subtitle]) {
  return `<style>${BASE_CSS}
    h1{position:absolute;top:70px;left:0;right:0;text-align:center;font-size:72px;font-weight:700;letter-spacing:-.03em;line-height:1.05}
    p{position:absolute;top:158px;left:0;right:0;text-align:center;font-size:28px;color:#9fd9d3;letter-spacing:-.01em}
    .win{position:absolute;left:230px;top:250px;width:1460px;height:821px;border-radius:22px;overflow:hidden;
      box-shadow:0 0 0 2px rgba(255,255,255,.12),0 50px 120px rgba(0,0,0,.65),0 0 160px rgba(52,198,186,.18)}
    .win img{width:100%;height:100%;display:block}
  </style><h1>${title}</h1><p>${subtitle}</p><div class="win"><img src="${image}"></div>`;
}

async function markSvg() {
  return readFile(MARK, 'utf8');
}

function inlineMark(svg, size) {
  return svg.replace('<svg ', `<svg width="${size}" height="${size}" `);
}

/** Writes the six screenshots of `lang` into `<outDir>/screenshots`. */
export async function composeScreenshots({ lang, rawFiles, scenes, outDir }) {
  const browser = await chromium.launch({ executablePath: CHROME });
  try {
    const headlines = textsOf(lang).headlines;
    let index = 1;
    for (const scene of scenes) {
      await render(browser, {
        html: screenshotHtml(await png(rawFiles[scene]), headlines[scene]),
        width: 1920,
        height: 1080,
        scale: 2,
        out: join(outDir, 'screenshots', `${String(index).padStart(2, '0')}-${scene}.png`),
      });
      index += 1;
    }
  } finally {
    await browser.close();
  }
}

/** Writes the poster, box art, tiles and hero art of `lang` into `<outDir>/logos`. */
export async function composeLogos({ lang, rawFiles, outDir }) {
  const browser = await chromium.launch({ executablePath: CHROME });
  const svg = await markSvg();
  const t = textsOf(lang);
  const logos = join(outDir, 'logos');
  const stacked = (markSize, title, tagline) => `<style>${BASE_CSS}
    .c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${markSize * 0.08}px;text-align:center;padding:0 8%}
    .c svg{filter:drop-shadow(0 ${markSize * 0.06}px ${markSize * 0.12}px rgba(0,0,0,.5))}
    h1{font-size:${markSize * 0.15}px;font-weight:700;letter-spacing:-.03em;margin-top:${markSize * 0.06}px}
    p{font-size:${markSize * 0.075}px;color:#9fd9d3}
  </style><div class="c">${inlineMark(svg, markSize)}<h1>${title}</h1><p>${tagline}</p></div>`;
  try {
    await render(browser, { html: stacked(760, 'Agent Remote Control', t.heroTagline), width: 1440, height: 2160, out: join(logos, 'poster-1440x2160.png') });
    await render(browser, { html: stacked(900, 'Agent Remote Control', t.heroTagline), width: 2160, height: 2160, out: join(logos, 'box-art-2160x2160.png') });
    for (const size of [300, 150, 71]) {
      await render(browser, {
        html: `<style>*{margin:0}html,body{width:${size}px;height:${size}px;background:#090b0c}</style>${inlineMark(svg.replace(/ rx="112"/, ''), size)}`,
        width: size,
        height: size,
        out: join(logos, `tile-${size}x${size}.png`),
      });
    }
    const chat = await png(rawFiles.chat);
    const agents = await png(rawFiles.agents);
    await render(browser, {
      html: `<style>${BASE_CSS}
        .m{position:absolute;left:300px;top:660px}
        .m svg{filter:drop-shadow(0 40px 80px rgba(0,0,0,.55))}
        .w{position:absolute;border-radius:28px;overflow:hidden;box-shadow:0 0 0 2px rgba(255,255,255,.12),0 60px 140px rgba(0,0,0,.65)}
        .w img{width:100%;display:block;margin-top:-9.2%}
      </style><div class="m">${inlineMark(svg, 840)}</div>
      <div class="w" style="left:1500px;top:230px;width:1900px;transform:rotate(-4deg)"><img src="${chat}"></div>
      <div class="w" style="left:1900px;top:1000px;width:1900px;transform:rotate(3deg)"><img src="${agents}"></div>`,
      width: 3840,
      height: 2160,
      out: join(logos, 'hero-art-3840x2160.png'),
    });
  } finally {
    await browser.close();
  }
}
