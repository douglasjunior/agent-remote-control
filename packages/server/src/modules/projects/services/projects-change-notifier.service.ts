import { Injectable, Logger } from '@nestjs/common';

import type { IProjectsChangeNotifierPort, ProjectsChangeListener } from '../ports/projects-change-notifier.port.js';


/** A listener that fails is logged, and the others still hear of the change. */
@Injectable()
export class ProjectsChangeNotifierService implements IProjectsChangeNotifierPort {
  private readonly logger = new Logger(ProjectsChangeNotifierService.name);
  private readonly listeners = new Set<ProjectsChangeListener>();

  onChange(listener: ProjectsChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify(): void {
    for (const listener of this.listeners) {
      void Promise.resolve()
        .then(() => listener())
        .catch((error: unknown) => this.logger.error(`projects_listener_failed: ${error instanceof Error ? error.message : String(error)}`));
    }
  }
}
