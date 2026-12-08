import { IAppUpdateOperations } from './app-update.port.js';


/** The updates of an installation that has none: it reports nothing and installs nothing. */
export class UnsupportedAppUpdateAdapter implements IAppUpdateOperations {
  readonly delivery = 'none';

  constructor(readonly offReason: string) {}

  onEvent(): void {
    // Nothing ever happens.
  }

  async check(): Promise<void> {
    // Nothing to look for.
  }

  async download(): Promise<void> {
    // Nothing to download.
  }

  async install(): Promise<void> {
    // Nothing to install.
  }
}
