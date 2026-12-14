export type ProjectFoldersListener = (projects: readonly string[]) => void | Promise<void>;

/**
 * Tells listeners the project folders of the workspace whenever one appears or goes away, whoever made the change: a
 * template, a clone an agent ran, a folder the user moved in.
 */
export interface IProjectFoldersChangeNotifierPort {
  onChange(listener: ProjectFoldersListener): () => void;
}

export const IProjectFoldersChangeNotifierPort = Symbol('IProjectFoldersChangeNotifierPort');
