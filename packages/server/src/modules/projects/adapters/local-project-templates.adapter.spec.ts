import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PROJECT_TEMPLATES } from '../constants/project-templates.constant.js';

import { LocalProjectTemplatesAdapter } from './local-project-templates.adapter.js';


describe('LocalProjectTemplatesAdapter', () => {
  let workspace: string;
  const adapter = new LocalProjectTemplatesAdapter();

  beforeEach(() => {
    workspace = mkdtempSync(join(tmpdir(), 'arc-templates-'));
  });

  afterEach(() => {
    rmSync(workspace, { recursive: true, force: true });
  });

  it('should copy the web app template without installed dependencies or build output', async () => {
    const directory = join(workspace, 'shop');

    await adapter.copy(PROJECT_TEMPLATES['web-app'], directory);

    expect(JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8')).scripts.dev).toBeDefined();
    expect(existsSync(join(directory, 'src', 'App.tsx'))).toBe(true);
    expect(existsSync(join(directory, 'node_modules'))).toBe(false);
  });

  it('should refuse a folder that already holds the files and keep them', async () => {
    const directory = join(workspace, 'shop');
    mkdirSync(directory);
    writeFileSync(join(directory, 'package.json'), 'mine');

    await expect(adapter.copy(PROJECT_TEMPLATES['web-app'], directory)).rejects.toThrow();
    expect(readFileSync(join(directory, 'package.json'), 'utf8')).toBe('mine');
  });

  it('should discard a folder', async () => {
    const directory = join(workspace, 'shop');
    mkdirSync(directory);

    await adapter.discard(directory);

    expect(existsSync(directory)).toBe(false);
  });
});
