import { Injectable } from '@nestjs/common';
import { cp, rm } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { ProjectTemplate } from '../constants/project-templates.constant.js';
import type { IProjectTemplatesPort } from '../ports/project-templates.port.js';


/**
 * `packages/server/templates`, four levels above this file: `src/modules/projects/adapters` when the server runs from
 * source and `dist/modules/projects/adapters` when it runs built, where the Docker image copies the templates beside
 * `dist`.
 */
const TEMPLATES_DIRECTORY = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../templates');

const LEFT_OUT = new Set(['node_modules', 'dist', '.git']);

@Injectable()
export class LocalProjectTemplatesAdapter implements IProjectTemplatesPort {
  async copy(template: ProjectTemplate, directory: string): Promise<void> {
    await cp(resolve(TEMPLATES_DIRECTORY, template.folder), directory, {
      recursive: true,
      force: false,
      errorOnExist: true,
      filter: source => !LEFT_OUT.has(basename(source)) && !source.endsWith('.tsbuildinfo'),
    });
  }

  async discard(directory: string): Promise<void> {
    await rm(directory, { recursive: true, force: true });
  }
}
