import type { IProjectFoldersChangeNotifierPort, ProjectFoldersListener } from '../ports/project-folders-change-notifier.port.js';


export class StubProjectFoldersChangeNotifierPort implements IProjectFoldersChangeNotifierPort {
  private readonly listeners = new Set<ProjectFoldersListener>();

  onChange(listener: ProjectFoldersListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(projects: readonly string[]): void {
    for (const listener of this.listeners) {
      void listener(projects);
    }
  }
}
