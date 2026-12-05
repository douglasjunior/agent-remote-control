import type { Translate } from './i18n/translator.js';
import type { Preferences } from './preferences.js';


export type TrayNoticeDependencies = {
  platform: NodeJS.Platform;
  preferences: Pick<Preferences, 'get' | 'update'>;
  /** Whether the app is quitting, which closes its windows too. */
  isQuitting(): boolean;
  show(title: string, body: string): void;
  translate: Translate;
};

/**
 * Closing the window leaves ARC running in the tray. Linux desktops hide or lack the tray more often than the other
 * systems, so the first close says where ARC went.
 */
export class TrayNotice {
  constructor(private readonly deps: TrayNoticeDependencies) {}

  windowClosed(): void {
    const { platform, preferences, isQuitting, show, translate } = this.deps;
    if (platform !== 'linux' || isQuitting() || preferences.get().trayNoticeShown) {
      return;
    }
    preferences.update({ trayNoticeShown: true });
    show(translate('trayNotice.title'), translate('trayNotice.body'));
  }
}
