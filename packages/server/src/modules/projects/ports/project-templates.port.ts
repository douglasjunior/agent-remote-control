import type { ProjectTemplate } from '../constants/project-templates.constant.js';


export interface IProjectTemplatesPort {
  /** Copies the template into `directory`, which must not exist, leaving out installed dependencies and build output. */
  copy(template: ProjectTemplate, directory: string): Promise<void>;
  /** Removes a folder that `copy` made. */
  discard(directory: string): Promise<void>;
}

export const IProjectTemplatesPort = Symbol('IProjectTemplatesPort');
