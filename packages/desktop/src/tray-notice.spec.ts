import { Preferences } from './preferences.js';
import { TrayNotice } from './tray-notice.js';


function create(options: { platform?: NodeJS.Platform; quitting?: boolean; shown?: boolean } = {}) {
  const preferences = new Preferences({
    read: () => (options.shown ? '{"trayNoticeShown":true}' : undefined),
    write: () => undefined,
  });
  const shown: string[] = [];
  const notice = new TrayNotice({
    platform: options.platform ?? 'linux',
    preferences,
    isQuitting: () => options.quitting ?? false,
    show: (title, body) => shown.push(`${title}: ${body}`),
  });
  return { notice, preferences, shown };
}

describe('TrayNotice', () => {
  it('should say on the first close on Linux that ARC keeps running in the tray, and only once', () => {
    const { notice, preferences, shown } = create();

    notice.windowClosed();
    notice.windowClosed();

    expect(shown).toEqual(['ARC is still running: Closing the window keeps ARC running in the tray. Quit it from the tray icon.']);
    expect(preferences.get().trayNoticeShown).toBe(true);
  });

  it('should not say it again in a later launch', () => {
    const { notice, shown } = create({ shown: true });

    notice.windowClosed();

    expect(shown).toEqual([]);
  });

  it.each(['darwin', 'win32'] as const)('should stay silent on %s', (platform) => {
    const { notice, shown, preferences } = create({ platform });

    notice.windowClosed();

    expect(shown).toEqual([]);
    expect(preferences.get().trayNoticeShown).toBe(false);
  });

  it('should stay silent while the app quits', () => {
    const { notice, shown } = create({ quitting: true });

    notice.windowClosed();

    expect(shown).toEqual([]);
  });
});
