import { afterEach, beforeEach, describe, expect, it } from '@rstest/core';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ProjectTaskFolderConfigService } from './project-task-folder-config.service.js';


describe('ProjectTaskFolderConfigService', () => {
  let project: string;
  const service = new ProjectTaskFolderConfigService();

  const writeConfig = (content: string) => {
    mkdirSync(join(project, '.arc'));
    writeFileSync(join(project, '.arc', 'project.json'), content);
  };

  beforeEach(() => {
    project = mkdtempSync(join(tmpdir(), 'arc-project-config-'));
  });

  afterEach(() => {
    rmSync(project, { recursive: true, force: true });
  });

  it('should ask for nothing from a project without the file', async () => {
    await expect(service.read(project)).resolves.toEqual({ copy: [] });
  });

  it('should read the files to copy and the set-up command', async () => {
    writeConfig('{"copy": [".env", ".claude/settings.local.json"], "setup": "make deps"}');

    await expect(service.read(project)).resolves.toEqual({ copy: ['.env', '.claude/settings.local.json'], setup: 'make deps' });
  });

  it('should drop the paths that leave the project folder', async () => {
    writeConfig('{"copy": [".env", "../secret", "/etc/passwd", "..", ".", "a/../../b"]}');

    await expect(service.read(project)).resolves.toEqual({ copy: ['.env'] });
  });

  it.each(['not json', '[]', '{"copy": "x"}', '{"setup": ""}'])('should ignore a file that is not the expected shape: %s', async (content) => {
    writeConfig(content);

    await expect(service.read(project)).resolves.toEqual({ copy: [] });
  });
});
