import type { ProjectTemplate } from '../constants/project-templates.constant.js';
import { EMPTY_PROJECT_SETTINGS, type ProjectSettings } from '../models/project-settings.model.js';
import type { IProjectRepositoryPort } from '../ports/project-repository.port.js';
import type { IProjectSettingsPort } from '../ports/project-settings.port.js';
import type { IProjectSetupPort, ProjectSetupResult } from '../ports/project-setup.port.js';
import type { IProjectTemplatesPort } from '../ports/project-templates.port.js';
import type { IProjectsChangeNotifierPort, ProjectsChangeListener } from '../ports/projects-change-notifier.port.js';


export class StubProjectTemplatesPort implements IProjectTemplatesPort {
  readonly copied: { template: string; directory: string }[] = [];
  readonly discarded: string[] = [];
  copyError: unknown = null;

  async copy(template: ProjectTemplate, directory: string): Promise<void> {
    if (this.copyError) {
      throw this.copyError;
    }
    this.copied.push({ template: template.id, directory });
  }

  async discard(directory: string): Promise<void> {
    this.discarded.push(directory);
  }
}

export class StubProjectRepositoryPort implements IProjectRepositoryPort {
  readonly initialized: string[] = [];
  error: Error | null = null;

  async initialize(directory: string): Promise<void> {
    if (this.error) {
      throw this.error;
    }
    this.initialized.push(directory);
  }
}

export class StubProjectSetupPort implements IProjectSetupPort {
  readonly runs: { directory: string; command: string }[] = [];
  result: ProjectSetupResult = { ok: true };

  async run(directory: string, command: string): Promise<ProjectSetupResult> {
    this.runs.push({ directory, command });
    return this.result;
  }
}

export class StubProjectSettingsPort implements IProjectSettingsPort {
  readonly byProject = new Map<string, ProjectSettings>();
  private readonly listeners = new Set<(project: string) => void>();

  async get(project: string): Promise<ProjectSettings> {
    return this.byProject.get(project) ?? EMPTY_PROJECT_SETTINGS;
  }

  async save(project: string, change: Partial<ProjectSettings>): Promise<void> {
    this.byProject.set(project, { ...await this.get(project), ...change });
    if (Object.keys(change).some(field => field !== 'previewPort')) {
      this.listeners.forEach(listener => listener(project));
    }
  }

  onCommandsChange(listener: (project: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export class StubProjectsChangeNotifierPort implements IProjectsChangeNotifierPort {
  notifications = 0;
  private readonly listeners = new Set<ProjectsChangeListener>();
  private readonly pending: Promise<void>[] = [];

  onChange(listener: ProjectsChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify(): void {
    this.notifications++;
    for (const listener of this.listeners) {
      this.pending.push(Promise.resolve().then(() => listener()));
    }
  }

  async flush(): Promise<void> {
    await Promise.all(this.pending.splice(0));
  }
}
