import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { NODE_MINIMUM_MAJOR } from './requirements.constant.js';


const TEMPLATES_DIR = join(import.meta.dirname, '..', '..', '..', '..', 'templates');

describe('NODE_MINIMUM_MAJOR', () => {
  it.each(readdirSync(TEMPLATES_DIR))('should be the engines.node of the %s template', (template) => {
    const manifest = JSON.parse(readFileSync(join(TEMPLATES_DIR, template, 'package.json'), 'utf8')) as { engines?: { node?: string } };

    expect(manifest.engines?.node).toBe(`>=${NODE_MINIMUM_MAJOR}`);
  });
});
