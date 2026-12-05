import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';


const root = resolve(import.meta.dirname, '..');

describe('web app manifest', () => {
  const manifest = JSON.parse(readFileSync(resolve(root, 'public/manifest.webmanifest'), 'utf8'));

  it('should describe one standalone app scoped to the whole origin', () => {
    expect(manifest).toMatchObject({ id: '/', scope: '/', start_url: '/', display: 'standalone' });
  });

  it('should list existing icons of 192 and 512 px and a maskable one', () => {
    expect(manifest.icons.map((icon: { sizes: string; purpose: string }) => `${icon.sizes} ${icon.purpose}`)).toEqual(['192x192 any', '512x512 any', '512x512 maskable']);
    for (const icon of manifest.icons) {
      expect(existsSync(resolve(root, `public${icon.src}`))).toBe(true);
    }
  });

  it('should link the icons that index.html names', () => {
    const html = readFileSync(resolve(root, 'index.html'), 'utf8');
    for (const [, href] of html.matchAll(/<link rel="(?:icon|apple-touch-icon)"[^>]* href="([^"]+)"/g)) {
      expect(existsSync(resolve(root, `public${href}`))).toBe(true);
    }
  });

  it('should be linked from index.html', () => {
    expect(readFileSync(resolve(root, 'index.html'), 'utf8')).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
  });
});
