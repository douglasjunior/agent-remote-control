import { DesktopBridge } from './desktop-bridge.js';


const PAGE = 'app://arc/c/1';

function create() {
  const sent: { channel: string; payload: unknown }[] = [];
  const calls: string[] = [];
  const bridge = new DesktopBridge({
    version: '1.2.3',
    origins: ['app://arc'],
    send: (channel, payload) => sent.push({ channel, payload }),
    restartToUpdate: () => calls.push('restart'),
    openExternal: url => calls.push(`open ${url}`),
  });
  return { bridge, sent, calls };
}

describe('DesktopBridge', () => {
  it('should give a starting renderer the version, the address and the update', () => {
    const { bridge } = create();
    expect(bridge.init(PAGE)).toEqual({ version: '1.2.3', address: null, update: { kind: 'none' } });

    bridge.setAddress({ url: 'ws://127.0.0.1:4317', token: 't' });
    bridge.setUpdate({ kind: 'ready', version: '2.0.0', action: 'restart' });

    expect(bridge.init(PAGE)).toEqual({
      version: '1.2.3',
      address: { url: 'ws://127.0.0.1:4317', token: 't' },
      update: { kind: 'ready', version: '2.0.0', action: 'restart' },
    });
  });

  it('should tell the renderer every change of the address and of the update', () => {
    const { bridge, sent } = create();

    bridge.setAddress({ url: 'ws://127.0.0.1:4400', token: 'next' });
    bridge.setAddress(null);
    bridge.setUpdate({ kind: 'none' });

    expect(sent).toEqual([
      { channel: 'desktop:address', payload: { url: 'ws://127.0.0.1:4400', token: 'next' } },
      { channel: 'desktop:address', payload: null },
      { channel: 'desktop:update', payload: { kind: 'none' } },
    ]);
  });

  it('should answer no page but the renderer', () => {
    const { bridge, calls } = create();
    bridge.setUpdate({ kind: 'ready', version: '2.0.0', action: 'restart' });

    expect(bridge.init('http://127.0.0.1:4317/preview')).toBeNull();
    expect(bridge.init('')).toBeNull();
    bridge.restartToUpdate('http://127.0.0.1:4317/');
    bridge.openExternal('http://127.0.0.1:4317/', 'https://example.com');

    expect(calls).toEqual([]);
  });

  it('should install the update only when one is ready', () => {
    const { bridge, calls } = create();

    bridge.restartToUpdate(PAGE);
    bridge.setUpdate({ kind: 'ready', version: '2.0.0', action: 'restart' });
    bridge.restartToUpdate(PAGE);

    expect(calls).toEqual(['restart']);
  });

  it('should open web addresses in the browser and refuse anything else', () => {
    const { bridge, calls } = create();

    bridge.openExternal(PAGE, 'https://example.com/docs');
    bridge.openExternal(PAGE, 'http://localhost:3000');
    bridge.openExternal(PAGE, 'file:///etc/passwd');
    bridge.openExternal(PAGE, 'javascript:alert(1)');
    bridge.openExternal(PAGE, 'not a url');
    bridge.openExternal(PAGE, 42);

    expect(calls).toEqual(['open https://example.com/docs', 'open http://localhost:3000']);
  });
});
