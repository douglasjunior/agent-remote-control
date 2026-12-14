import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { IFolderWatchPort } from '../ports/folder-watch.port.js';
import type { IProjectFoldersChangeNotifierPort, ProjectFoldersListener } from '../ports/project-folders-change-notifier.port.js';
import { IWorkspacePort } from '../ports/workspace.port.js';


export const WATCH_RETRY_FIRST_MS = 1_000;
export const WATCH_RETRY_MAX_MS = 60_000;

/**
 * Watches the entries of the workspace directory and, after each burst of changes, lists its project folders again;
 * listeners hear the list whenever it differs from the last one, the first listing included. Watching starts before the
 * first listing, so a folder made while the server starts is not missed, and listings run one at a time, so a slow one
 * never overwrites a newer list. A workspace directory that goes away or is replaced is made again and watched anew;
 * one that cannot be watched is tried again after `WATCH_RETRY_FIRST_MS`, doubling up to `WATCH_RETRY_MAX_MS`, and
 * listed each time it is watched again. A failure is logged and never stops the server.
 */
@Injectable()
export class ProjectFoldersWatchService implements IProjectFoldersChangeNotifierPort, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ProjectFoldersWatchService.name);
  private readonly listeners = new Set<ProjectFoldersListener>();
  private known: readonly string[] = [];
  private listing: Promise<void> = Promise.resolve();
  private stopWatching?: () => void;
  private retry?: ReturnType<typeof setTimeout>;
  private retryDelayMs = WATCH_RETRY_FIRST_MS;
  private destroyed = false;

  constructor(
    @Inject(IWorkspacePort) private readonly workspace: IWorkspacePort,
    @Inject(IFolderWatchPort) private readonly folders: IFolderWatchPort,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.watch();
    await this.listing;
  }

  onModuleDestroy(): void {
    this.destroyed = true;
    clearTimeout(this.retry);
    this.stopWatching?.();
  }

  onChange(listener: ProjectFoldersListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private async watch(): Promise<void> {
    if (this.destroyed) {
      return;
    }
    const directory = this.workspace.getBaseDirectory();
    try {
      await this.workspace.ensureDirectory(directory);
    } catch (error) {
      this.logger.error(`project_folders_directory_failed: ${errorText(error)}`);
    }
    if (this.destroyed) {
      return;
    }
    const stop = this.folders.watchEntries(directory, { onChange: () => this.refresh(), onLost: () => this.watchAgain() });
    if (stop === null) {
      this.scheduleRetry();
      return;
    }
    this.stopWatching = stop;
    this.retryDelayMs = WATCH_RETRY_FIRST_MS;
    this.refresh();
  }

  /** Warns once per run of failures: a directory that stays unwatchable is tried again quietly. */
  private scheduleRetry(): void {
    if (this.retryDelayMs === WATCH_RETRY_FIRST_MS) {
      this.logger.warn(`project_folders_watch_failed: trying again, waiting up to ${WATCH_RETRY_MAX_MS} ms between tries`);
    }
    this.retry = setTimeout(() => void this.watch(), this.retryDelayMs);
    this.retry.unref();
    this.retryDelayMs = Math.min(this.retryDelayMs * 2, WATCH_RETRY_MAX_MS);
  }

  private watchAgain(): void {
    this.logger.warn('project_folders_watch_lost: watching the workspace directory again');
    void this.watch();
  }

  private refresh(): void {
    this.listing = this.listing.then(async () => {
      const projects = await this.workspace.listProjectFolders();
      if (projects.join('\n') !== this.known.join('\n')) {
        this.known = projects;
        this.notify(projects);
      }
    }).catch((error: unknown) => this.logger.error(`project_folders_list_failed: ${errorText(error)}`));
  }

  private notify(projects: readonly string[]): void {
    for (const listener of this.listeners) {
      void Promise.resolve()
        .then(() => listener(projects))
        .catch((error: unknown) => this.logger.error(`project_folders_listener_failed: ${errorText(error)}`));
    }
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
