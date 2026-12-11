import type { ProjectPreview } from '../models/project-preview.model.js';


/** How each project runs its previews, by the name of its folder in the workspace, and the ports its services keep. */
export interface IProjectPreviewPort {
  /** `null` while no preview is recorded for the project. */
  get(project: string): Promise<ProjectPreview | null>;
  /** Replaces the project's preview, and forgets the ports of the services it no longer has. */
  save(project: string, preview: ProjectPreview): Promise<void>;
  /**
   * Reads the project's preview and saves what `change` makes of it, as `save` does, with nothing written between the
   * read and the write; `change` returns `undefined` to save nothing. Resolves with what was saved, if anything.
   */
  update(project: string, change: (current: ProjectPreview | null) => ProjectPreview | undefined): Promise<ProjectPreview | undefined>;
  /** The loopback port each service of the project folder's previews was given last, by service name. */
  ports(project: string): Promise<ReadonlyMap<string, number>>;
  savePort(project: string, service: string, port: number): Promise<void>;
  /** `listener` hears the name of every project whose preview a save replaced; the returned function removes it. */
  onChange(listener: (project: string) => void): () => void;
}

export const IProjectPreviewPort = Symbol('IProjectPreviewPort');
