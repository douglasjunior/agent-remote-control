// Renders the icons of the app into build/ from branding/arc.svg. Run it by hand when the art changes and commit the PNGs.
// Resvg comes from the web package, which renders its own icons with it.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';

import { iconRenders } from './lib/icons.mjs';


const root = resolve(import.meta.dirname, '..');
const { Resvg } = createRequire(resolve(root, '../web/package.json'))('@resvg/resvg-js');

const source = readFileSync(resolve(root, 'branding/arc.svg'), 'utf8');
mkdirSync(resolve(root, 'build'), { recursive: true });
for (const { output, svg, size } of iconRenders(source)) {
  const file = resolve(root, 'build', output);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng());
}
