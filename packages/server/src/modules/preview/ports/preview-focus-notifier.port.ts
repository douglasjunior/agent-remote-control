import type { PreviewTask } from '@agent-remote-control/protocol/preview';


export type PreviewFocusEvent = {
  readonly conversationId: string;
  readonly project: string;
  readonly task?: PreviewTask;
  /** The preview (a web service) to show. */
  readonly service: string;
};

export type PreviewFocusListener = (event: PreviewFocusEvent) => void | Promise<void>;

/** Tells open web channels to open and focus the preview panel on a target for a conversation. */
export interface IPreviewFocusNotifierPort {
  onFocus(listener: PreviewFocusListener): () => void;
  notify(event: PreviewFocusEvent): void;
}

export const IPreviewFocusNotifierPort = Symbol('IPreviewFocusNotifierPort');
