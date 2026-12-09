import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PROJECT_TEMPLATES } from '../../projects/constants/project-templates.constant.js';

import { NODE_MINIMUM_MAJOR } from './requirements.constant.js';


const TEMPLATES_DIR = join(import.meta.dirname, '..', '..', '..', '..', 'templates');

describe('NODE_MINIMUM_MAJOR', () => {
  it.each(Object.values(PROJECT_TEMPLATES).map(template => template.folder))('should be the engines.node of the %s template', (folder) => {
    const manifest = JSON.parse(readFileSync(join(TEMPLATES_DIR, folder, 'package.json'), 'utf8')) as { engines?: { node?: string } };

    expect(manifest.engines?.node).toBe(`>=${NODE_MINIMUM_MAJOR}`);
  });
});
