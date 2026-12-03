import type { ProjectSettings } from '../models/project-settings.model.js';


/** The setup and dev commands of each project, by the name of its folder in the workspace. */
export interface IProjectSettingsPort {
  get(project: string): Promise<ProjectSettings>;
  /** Changes only the fields given. */
  save(project: string, change: Partial<ProjectSettings>): Promise<void>;
}

export const IProjectSettingsPort = Symbol('IProjectSettingsPort');
