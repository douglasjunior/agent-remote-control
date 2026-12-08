import { IAppUpdatePort } from './app-update.port.js';


/** The updates of an installation that has none: it reports nothing and installs nothing. */
export class UnsupportedAppUpdateAdapter implements IAppUpdatePort {
  readonly delivery = 'none';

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
