import { hasValue } from '@agent-remote-control/protocol/project-variables';
import { Inject, Injectable } from '@nestjs/common';

import { IProjectVariablesPort, type StoredVariable } from '../../projects/ports/project-variables.port.js';

import { OutputMasker } from './output-masker.js';

/**
 * The variables the previews of each project pass to their services and the masker that hides their values in every
 * output. A project's snapshot holds every stored variable, hidden services included, and is read when the project first
 * starts a preview and again whenever its variables change; a project's task folders use the project's snapshot.
 */
@Injectable()
export class PreviewVariablesService {
  private readonly snapshots = new Map<string, readonly StoredVariable[]>();
  private readonly loading = new Map<string, Promise<void>>();
  /** The reads of each project, numbered as they start; the snapshot only takes a read newer than the one it holds. */
  private readonly reads = new Map<string, { started: number; applied: number }>();
  private readonly maskers = new Map<string, OutputMasker>();

  constructor(@Inject(IProjectVariablesPort) private readonly variables: IProjectVariablesPort) {}

  /** Whether the project has a snapshot or is reading its first one. */
  isKnown(project: string): boolean {
    return this.snapshots.has(project) || this.loading.has(project);
  }

  /** Whether the project's first snapshot is held. */
  isLoaded(project: string): boolean {
    return this.snapshots.has(project);
  }

  /** Reads the project's variables once; callers that arrive while it reads share it. A failed read is read again by the next call. */
  load(project: string): Promise<void> {
    let loading = this.loading.get(project);
    if (loading === undefined) {
      loading = this.refresh(project).then(() => undefined).finally(() => this.loading.delete(project));
      this.loading.set(project, loading);
    }
    return loading;
  }

  /**
   * Reads the project's variables into the snapshot, unless a read that started after this one already did. Tells
   * whether the texts its masker hides changed.
   */
  async refresh(project: string): Promise<boolean> {
    const reads = this.reads.get(project) ?? { started: 0, applied: 0 };
    this.reads.set(project, reads);
    const read = ++reads.started;
    const rows = await this.variables.all(project);
    if (read <= reads.applied) {
      return false;
    }
    reads.applied = read;
    this.snapshots.set(project, rows);
    return this.maskerOf(project).replace(rows.map(row => row.value));
  }

  /** The variables of `service` that have a value, which its processes receive. */
  of(project: string, service: string): Readonly<Record<string, string>> {
    const rows = (this.snapshots.get(project) ?? []).filter(row => row.service === service && hasValue(row.value));
    return Object.fromEntries(rows.map(row => [row.key, row.value]));
  }

  /** Hides the values of the project's snapshot; it follows the snapshot. */
  maskerOf(project: string): OutputMasker {
    let masker = this.maskers.get(project);
    if (masker === undefined) {
      masker = new OutputMasker();
      this.maskers.set(project, masker);
    }
    return masker;
  }
}
