import { Injectable, Logger } from '@nestjs/common';

import type {
  IPreviewReloadNotifierPort,
  PreviewReloadEvent,
  PreviewReloadListener,
} from '../ports/preview-reload-notifier.port.js';


@Injectable()
export class PreviewReloadNotifierService implements IPreviewReloadNotifierPort {
  private readonly logger = new Logger(PreviewReloadNotifierService.name);
  private readonly listeners = new Set<PreviewReloadListener>();

  onReload(listener: PreviewReloadListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify(event: PreviewReloadEvent): void {
    for (const listener of this.listeners) {
      void Promise.resolve()
        .then(() => listener(event))
        .catch((error: unknown) => this.logger.error(`preview_reload_listener_failed: ${error instanceof Error ? error.message : String(error)}`));
    }
  }
}
