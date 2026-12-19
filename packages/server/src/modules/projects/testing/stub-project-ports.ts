import { compareVariableKeys } from '@agent-remote-control/protocol/project-variables';

import type { ProjectTemplate } from '../constants/project-templates.constant.js';
import type { ProjectPreview } from '../models/project-preview.model.js';
import type { IProjectPreviewPort, ProjectPreviewDecision } from '../ports/project-preview.port.js';
import type { IProjectRepositoryPort } from '../ports/project-repository.port.js';
import type { IProjectSetupPort, ProjectSetupResult } from '../ports/project-setup.port.js';
import type { IProjectTemplatesPort } from '../ports/project-templates.port.js';
import type { IProjectVariablesPort, StoredVariable, VariablesContext, VariablesDecision } from '../ports/project-variables.port.js';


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

export class StubProjectVariablesPort implements IProjectVariablesPort {
  private readonly byProject = new Map<string, StoredVariable[]>();
  private readonly listeners = new Set<(project: string) => void>();

  constructor(private readonly previews: StubProjectPreviewPort) {}

  /** The rows of the project, in the order the adapter reads them. */
  rows(project: string): readonly StoredVariable[] {
    return [...this.byProject.get(project) ?? []].sort((a, b) => (a.service === b.service ? 0 : a.service < b.service ? -1 : 1) || compareVariableKeys(a.key, b.key));
  }

  async all(project: string): Promise<readonly StoredVariable[]> {
    return this.rows(project);
  }

  async read<Result>(project: string, read: (context: VariablesContext) => Result): Promise<Result> {
    return read(this.context(project));
  }

  async update<Result>(project: string, decide: (context: VariablesContext) => VariablesDecision<Result>): Promise<Result> {
    const { change, result } = decide(this.context(project));
    if (change === undefined) {
      return result;
    }
    const seen = new Set<string>();
    for (const { service, key } of change.rows) {
      const identity = JSON.stringify([service, key.toLowerCase()]);
      if (!change.services.includes(service) || seen.has(identity)) {
        throw new Error(`The change holds the row "${service}"."${key}" outside its services or twice, which the database refuses`);
      }
      seen.add(identity);
    }
    const kept = (this.byProject.get(project) ?? []).filter(row => !change.services.includes(row.service));
    this.byProject.set(project, [...kept, ...change.rows]);
    this.listeners.forEach(listener => listener(project));
    return result;
  }

  onChange(listener: (project: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private context(project: string): VariablesContext {
    return { preview: this.previews.byProject.get(project) ?? null, stored: this.rows(project) };
  }
}
