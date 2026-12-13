import type { ProjectTemplate } from '../constants/project-templates.constant.js';
import type { ProjectPreview } from '../models/project-preview.model.js';
import type { IProjectPreviewPort, ProjectPreviewDecision } from '../ports/project-preview.port.js';
import type { IProjectRepositoryPort } from '../ports/project-repository.port.js';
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

export class StubProjectPreviewPort implements IProjectPreviewPort {
  readonly byProject = new Map<string, ProjectPreview>();
  readonly portsByProject = new Map<string, Map<string, number>>();
  private readonly listeners = new Set<(project: string) => void>();

  async get(project: string): Promise<ProjectPreview | null> {
    return this.byProject.get(project) ?? null;
  }

  async save(project: string, preview: ProjectPreview): Promise<void> {
    await this.update(project, () => ({ save: preview, result: undefined }));
  }

  async update<Result>(project: string, decide: (current: ProjectPreview | null) => ProjectPreviewDecision<Result>): Promise<Result> {
    const { save: preview, result } = decide(this.byProject.get(project) ?? null);
    if (preview === undefined) {
      return result;
    }
    this.byProject.set(project, preview);
    const names = preview.services.map(service => service.name);
    for (const service of this.portsByProject.get(project)?.keys() ?? []) {
      if (!names.includes(service)) {
        this.portsByProject.get(project)!.delete(service);
      }
    }
    this.listeners.forEach(listener => listener(project));
    return result;
  }

  async ports(project: string): Promise<ReadonlyMap<string, number>> {
    return new Map(this.portsByProject.get(project));
  }

  async savePort(project: string, service: string, port: number): Promise<void> {
    this.portsByProject.set(project, new Map(this.portsByProject.get(project)).set(service, port));
  }

  onChange(listener: (project: string) => void): () => void {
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
