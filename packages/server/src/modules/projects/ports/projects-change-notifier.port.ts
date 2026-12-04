export type ProjectsChangeListener = () => void | Promise<void>;

/** Tells inbound channels when a project folder is created so open clients refresh their project list. */
export interface IProjectsChangeNotifierPort {
  onChange(listener: ProjectsChangeListener): () => void;
  notify(): void;
}

export const IProjectsChangeNotifierPort = Symbol('IProjectsChangeNotifierPort');
