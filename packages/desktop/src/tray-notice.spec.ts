import { Translator } from './i18n/translator.js';
import { Preferences } from './preferences.js';
import { TrayNotice } from './tray-notice.js';


function create(options: { platform?: NodeJS.Platform; quitting?: boolean; shown?: boolean; language?: 'en' | 'pt' | 'es' } = {}) {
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
    translate: new Translator(options.language ?? 'en').t,
  });
  return { notice, preferences, shown };
}

describe('TrayNotice', () => {
  it('should write the notice in the language in use', () => {
    const { notice, shown } = create({ language: 'es' });

    notice.windowClosed();

    expect(shown).toEqual(['ARC sigue en ejecución: Al cerrar la ventana, ARC sigue funcionando en la bandeja. Sal de él desde el icono de la bandeja.']);
  });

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
