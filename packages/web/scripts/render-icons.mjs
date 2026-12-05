// Renders the PNG icons of the web app from the SVG sources in public/icons.
import { Resvg } from '@resvg/resvg-js';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';


const icons = resolve(import.meta.dirname, '../public/icons');

const renders = [
  { source: 'icon.svg', output: 'icon-192.png', size: 192 },
  { source: 'icon.svg', output: 'icon-512.png', size: 512 },
  { source: 'icon-maskable.svg', output: 'icon-maskable-512.png', size: 512 },
  { source: 'icon-maskable.svg', output: 'apple-touch-icon.png', size: 180 },
];

for (const { source, output, size } of renders) {
  const svg = readFileSync(resolve(icons, source), 'utf8');
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();
  writeFileSync(resolve(icons, output), png);
}
