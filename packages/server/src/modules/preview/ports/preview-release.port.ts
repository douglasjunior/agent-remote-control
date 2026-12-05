/**
 * Coordinates task-folder release with running previews: blocks new previews in the folder and stops every running
 * one (dev and bundled), awaiting their processes, while the release runs.
 */
export interface IPreviewReleasePort {
  duringRelease<T>(folder: string, work: () => Promise<T>): Promise<T>;
}

export const IPreviewReleasePort = Symbol('IPreviewReleasePort');
