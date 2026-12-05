import { afterEach, beforeEach, describe, expect, it } from '@rstest/core';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { discoverRepositories } from './repository-discovery.util.js';


describe('discoverRepositories', () => {
  let project: string;

  beforeEach(() => {
    project = mkdtempSync(join(tmpdir(), 'arc-discovery-'));
  });

  afterEach(() => {
    rmSync(project, { recursive: true, force: true });
  });

  it('should find the project itself and the clones inside it, outermost first', async () => {
    mkdirSync(join(project, '.git'));
    mkdirSync(join(project, 'repositories', 'web', '.git'), { recursive: true });
    mkdirSync(join(project, 'repositories', 'api', '.git'), { recursive: true });

    await expect(discoverRepositories(project)).resolves.toEqual(['.', 'repositories/api', 'repositories/web']);
  });

  it('should find the clones of a plain folder', async () => {
    mkdirSync(join(project, 'api', '.git'), { recursive: true });
    mkdirSync(join(project, 'docs'));

    await expect(discoverRepositories(project)).resolves.toEqual(['api']);
  });

  it('should skip dot folders, node_modules, worktree markers and folders too deep', async () => {
    mkdirSync(join(project, '.hidden', '.git'), { recursive: true });
    mkdirSync(join(project, 'node_modules', 'dep', '.git'), { recursive: true });
    mkdirSync(join(project, 'linked'));
    writeFileSync(join(project, 'linked', '.git'), 'gitdir: /elsewhere');
    mkdirSync(join(project, 'a', 'b', 'c', 'd', 'e', '.git'), { recursive: true });

    await expect(discoverRepositories(project)).resolves.toEqual([]);
  });

  it('should find nothing in a folder that does not exist', async () => {
    await expect(discoverRepositories(join(project, 'missing'))).resolves.toEqual([]);
  });
});
