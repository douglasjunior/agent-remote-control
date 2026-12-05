import type { PreviewTask } from '@agent-remote-control/protocol/preview';


export type PreviewReloadEvent = {
  readonly project: string;
  readonly task?: PreviewTask;
};

export type PreviewReloadListener = (event: PreviewReloadEvent) => void | Promise<void>;

/** Tells open web channels to reload panels showing a preview target. */
export interface IPreviewReloadNotifierPort {
  onReload(listener: PreviewReloadListener): () => void;
  notify(event: PreviewReloadEvent): void;
}

export const IPreviewReloadNotifierPort = Symbol('IPreviewReloadNotifierPort');
