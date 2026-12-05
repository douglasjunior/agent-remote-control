/**
 * Coordinates task-folder release with running previews: blocks new previews in the folder and stops every running
 * one (dev and bundled), awaiting their processes, while the release runs. The previews end as `released` when the
 * work reports the folder released, and as a stop their panels reopen when the folder stays.
 */
export interface IPreviewReleasePort {
  duringRelease<T extends { readonly released: boolean }>(folder: string, work: () => Promise<T>): Promise<T>;
}

export const IPreviewReleasePort = Symbol('IPreviewReleasePort');
