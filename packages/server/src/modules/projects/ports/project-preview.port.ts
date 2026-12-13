import type { ProjectPreview } from '../models/project-preview.model.js';


/** What `update` makes of a recorded preview: the preview to save, if any, and what it answers. */
export type ProjectPreviewDecision<Result> = { readonly save?: ProjectPreview; readonly result: Result };

/** How each project runs its previews, by the name of its folder in the workspace, and the ports its services keep. */
export interface IProjectPreviewPort {
  /** `null` while no preview is recorded for the project. */
  get(project: string): Promise<ProjectPreview | null>;
  /** Replaces the project's preview, and forgets the ports of the services it no longer has. */
  save(project: string, preview: ProjectPreview): Promise<void>;
  /**
   * Reads the project's preview and acts on what `decide` makes of it, with nothing written between the read and the
   * write: saves its `save`, as `save` does, and resolves with its `result`.
   */
  update<Result>(project: string, decide: (current: ProjectPreview | null) => ProjectPreviewDecision<Result>): Promise<Result>;
  /** The loopback port each service of the project folder's previews was given last, by service name. */
  ports(project: string): Promise<ReadonlyMap<string, number>>;
  savePort(project: string, service: string, port: number): Promise<void>;
  /** `listener` hears the name of every project whose preview a save replaced; the returned function removes it. */
  onChange(listener: (project: string) => void): () => void;
}

export const IProjectPreviewPort = Symbol('IProjectPreviewPort');
