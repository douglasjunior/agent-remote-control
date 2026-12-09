import type { UiLanguage } from '@agent-remote-control/protocol/ui-language';

import { DesktopBridge } from './desktop-bridge.js';


const PAGE = { pageUrl: 'app://arc/c/1', contentsId: 7 };

function create(language: UiLanguage = 'en', opensSettings = true) {
  const sent: { channel: string; payload: unknown }[] = [];
  const calls: string[] = [];
  const bridge = new DesktopBridge({
    origins: ['app://arc'],
    isWindowContents: contentsId => contentsId === 7,
    connected: () => calls.push('connected'),
    changeSetting: key => calls.push(`change ${key}`),
    startupAction: action => calls.push(`action ${String(action)}`),
    send: (channel, payload) => sent.push({ channel, payload }),
    installUpdate: () => calls.push('install'),
    language: () => language,
    setLanguage: next => calls.push(`language ${next}`),
    microphone: {
      system: 'macos',
      current: () => 'denied',
      allow: async () => false,
      ...(opensSettings && { openSettings: () => calls.push('microphone settings') }),
    },
  });
  return { bridge, sent, calls };
}

describe('DesktopBridge', () => {
  it('should tell the renderer the microphone permission and open its settings, and nothing to another page', () => {
    const { bridge, calls } = create();
    const other = { pageUrl: 'https://example.com/', contentsId: 7 };

    expect(bridge.microphone(PAGE)).toEqual({ state: 'denied', system: 'macos', opensSettings: true });
    expect(bridge.microphone(other)).toBeNull();
    bridge.openMicrophoneSettings(PAGE);
    bridge.openMicrophoneSettings(other);

    expect(calls).toEqual(['microphone settings']);
  });

  it('should open no microphone settings where the system has none', () => {
    const { bridge, calls } = create('en', false);

    bridge.openMicrophoneSettings(PAGE);

    expect(calls).toEqual([]);
  });

  it('should hand the renderer the language in use', () => {
    expect(create('pt').bridge.init(PAGE)).toMatchObject({ language: 'pt' });
  });

  it('should keep a supported language the renderer chose and drop anything else', () => {
    const { bridge, calls } = create();

    bridge.setLanguage(PAGE, 'es');
    bridge.setLanguage(PAGE, 'fr');
    bridge.setLanguage(PAGE, 42);
    bridge.setLanguage({ pageUrl: 'https://example.com/', contentsId: 7 }, 'pt');

    expect(calls).toEqual(['language es']);
  });

  it('should give a starting renderer the address, the update and the startup state', () => {
    const { bridge } = create();
    expect(bridge.init(PAGE)).toEqual({ address: null, update: { kind: 'none' }, startup: { kind: 'starting' }, language: 'en' });

    bridge.setAddress({ url: 'ws://127.0.0.1:4317', token: 't' });
    bridge.setUpdate({ kind: 'ready', version: '2.0.0', action: 'restart' });
    bridge.setStartup({ kind: 'ready' });

    expect(bridge.init(PAGE)).toEqual({
      address: { url: 'ws://127.0.0.1:4317', token: 't' },
      update: { kind: 'ready', version: '2.0.0', action: 'restart' },
      startup: { kind: 'ready' },
      language: 'en',
    });
  });

  it('should tell the renderer every change of the address and of the update', () => {
    const { bridge, sent } = create();

    bridge.setAddress({ url: 'ws://127.0.0.1:4400', token: 'next' });
    bridge.setAddress(null);
    bridge.setStartup({ kind: 'error', lines: ['x'] });
    bridge.setUpdate({ kind: 'none' });

    expect(sent).toEqual([
      { channel: 'desktop:address', payload: { url: 'ws://127.0.0.1:4400', token: 'next' } },
      { channel: 'desktop:address', payload: null },
      { channel: 'desktop:startup', payload: { kind: 'error', lines: ['x'] } },
      { channel: 'desktop:update', payload: { kind: 'none' } },
    ]);
  });

  it('should answer no page but the renderer', () => {
    const { bridge, calls } = create();
    bridge.setUpdate({ kind: 'ready', version: '2.0.0', action: 'restart' });

    expect(bridge.init({ pageUrl: 'http://127.0.0.1:4317/preview', contentsId: 7 })).toBeNull();
    expect(bridge.init({ pageUrl: '', contentsId: 7 })).toBeNull();
    bridge.installUpdate({ pageUrl: 'http://127.0.0.1:4317/', contentsId: 7 });

    expect(calls).toEqual([]);
  });

  it('should answer no web contents but the main window\'s, whatever page it shows', () => {
    const { bridge, calls } = create();
    const other = { pageUrl: PAGE.pageUrl, contentsId: 8 };
    bridge.setUpdate({ kind: 'ready', version: '2.0.0', action: 'restart' });

    expect(bridge.init(other)).toBeNull();
    bridge.installUpdate(other);
    bridge.connected(other);
    bridge.startupAction(other, 'quit');

    expect(calls).toEqual([]);
  });

  it('should change only a setting the app changes through its own flow, for the renderer', () => {
    const { bridge, calls } = create();

    bridge.changeSetting(PAGE, 'WORKSPACE_DIR');
    bridge.changeSetting(PAGE, 'PORT');
    bridge.changeSetting(PAGE, 42);

    expect(calls).toEqual(['change WORKSPACE_DIR']);
  });

  it('should change no setting for another page or web contents', () => {
    const { bridge, calls } = create();

    bridge.changeSetting({ pageUrl: 'http://127.0.0.1:4317/', contentsId: 7 }, 'WORKSPACE_DIR');
    bridge.changeSetting({ pageUrl: PAGE.pageUrl, contentsId: 8 }, 'WORKSPACE_DIR');

    expect(calls).toEqual([]);
  });

  it('should pass a startup action of the renderer on', () => {
    const { bridge, calls } = create();

    bridge.startupAction(PAGE, 'try-again');

    expect(calls).toEqual(['action try-again']);
  });

  it('should tell the app when the renderer reports its connection', () => {
    const { bridge, calls } = create();

    bridge.connected(PAGE);

    expect(calls).toEqual(['connected']);
  });

  it('should install the update only when one is ready', () => {
    const { bridge, calls } = create();

    bridge.installUpdate(PAGE);
    bridge.setUpdate({ kind: 'ready', version: '2.0.0', action: 'restart' });
    bridge.installUpdate(PAGE);

    expect(calls).toEqual(['install']);
  });
});
