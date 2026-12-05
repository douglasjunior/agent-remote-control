import type { Preferences } from './preferences.js';


export type TrayNoticeDependencies = {
  platform: NodeJS.Platform;
  preferences: Pick<Preferences, 'get' | 'update'>;
  /** Whether the app is quitting, which closes its windows too. */
  isQuitting(): boolean;
  show(title: string, body: string): void;
};

/**
 * Closing the window leaves ARC running in the tray. Linux desktops hide or lack the tray more often than the other
 * systems, so the first close says where ARC went.
 */
export class TrayNotice {
  constructor(private readonly deps: TrayNoticeDependencies) {}

  windowClosed(): void {
    const { platform, preferences, isQuitting, show } = this.deps;
    if (platform !== 'linux' || isQuitting() || preferences.get().trayNoticeShown) {
      return;
    }
    preferences.update({ trayNoticeShown: true });
    show('ARC is still running', 'Closing the window keeps ARC running in the tray. Quit it from the tray icon.');
  }
}
