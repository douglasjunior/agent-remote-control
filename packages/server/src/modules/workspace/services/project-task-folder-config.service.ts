import { Injectable, Logger } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { isAbsolute, join, normalize, sep } from 'node:path';
import { z } from 'zod';

import type { ProjectTaskFolderConfig } from '../models/task-folder.model.js';


export const PROJECT_CONFIG_PATH = '.arc/project.json';

const CONFIG_SCHEMA = z.object({
  copy: z.array(z.string()).optional(),
  setup: z.string().trim().min(1).optional(),
});

/** Reads what a project says about its task folders from `.arc/project.json` in the project folder; a project without the file has none. */
@Injectable()
export class ProjectTaskFolderConfigService {
  private readonly logger = new Logger(ProjectTaskFolderConfigService.name);

  async read(projectPath: string): Promise<ProjectTaskFolderConfig> {
    const text = await readFile(join(projectPath, PROJECT_CONFIG_PATH), 'utf8').catch(() => undefined);
    if (text === undefined) {
      return { copy: [] };
    }
    const parsed = CONFIG_SCHEMA.safeParse(this.parseJson(text));
    if (!parsed.success) {
      this.logger.warn(`[Project Config Ignored] ${projectPath}: ${PROJECT_CONFIG_PATH} must be {"copy": [paths], "setup": "command"}`);
      return { copy: [] };
    }
    const copy = (parsed.data.copy ?? []).filter(path => this.isInside(path));
    return { copy, ...(parsed.data.setup ? { setup: parsed.data.setup } : {}) };
  }

  private parseJson(text: string): unknown {
    try {
      return JSON.parse(text);
    } catch {
      return undefined;
    }
  }

  private isInside(path: string): boolean {
    const normalized = normalize(path);
    return normalized !== '.' && !isAbsolute(normalized) && normalized !== '..' && !normalized.startsWith(`..${sep}`);
  }
}
