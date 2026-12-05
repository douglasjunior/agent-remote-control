import { Injectable, Logger } from '@nestjs/common';

import type {
  IPreviewFocusNotifierPort,
  PreviewFocusEvent,
  PreviewFocusListener,
} from '../ports/preview-focus-notifier.port.js';


@Injectable()
export class PreviewFocusNotifierService implements IPreviewFocusNotifierPort {
  private readonly logger = new Logger(PreviewFocusNotifierService.name);
  private readonly listeners = new Set<PreviewFocusListener>();

  onFocus(listener: PreviewFocusListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify(event: PreviewFocusEvent): void {
    for (const listener of this.listeners) {
      void Promise.resolve()
        .then(() => listener(event))
        .catch((error: unknown) => this.logger.error(`preview_focus_listener_failed: ${error instanceof Error ? error.message : String(error)}`));
    }
  }
}
