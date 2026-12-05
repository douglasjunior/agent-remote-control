import { fakeDesktopApi } from '../test/fake-desktop-api.js';

import { DesktopServerConnection } from './desktop-server-connection.js';
import type { ConnectionStatus } from './server-connection.js';


class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((message: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  readonly sent: unknown[] = [];
  closed = false;

  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(JSON.parse(data));
  }

  close() {
    this.closed = true;
  }
}

const sockets = () => FakeWebSocket.instances;
const latest = () => sockets()[sockets().length - 1];

describe('DesktopServerConnection', () => {
  let statuses: ConnectionStatus[];

  beforeEach(() => {
    rs.useFakeTimers();
    rs.stubGlobal('WebSocket', FakeWebSocket);
    FakeWebSocket.instances = [];
    statuses = [];
  });

  afterEach(() => {
    rs.useRealTimers();
    rs.unstubAllGlobals();
  });

  function create(api = fakeDesktopApi()) {
    const connection = new DesktopServerConnection(api);
    connection.onStatus(status => statuses.push(status));
    return { api, connection };
  }

  it('should connect to the address of the main process and sign in with its token', () => {
    const { connection } = create();
    expect(connection.hasAccessToken()).toBe(true);

    connection.connect();
    latest().onopen?.();

    expect(latest().url).toBe('ws://127.0.0.1:4317/ws');
    expect(latest().sent).toEqual([{ type: 'auth', token: 'desktop-token' }]);
  });

  it('should move to the new address and token when the server restarts', () => {
    const { api, connection } = create();
    connection.connect();
    const first = latest();

    api.changeAddress({ url: 'ws://127.0.0.1:4400', token: 'next-token' });

    expect(first.closed).toBe(true);
    expect(latest().url).toBe('ws://127.0.0.1:4400/ws');
    latest().onopen?.();
    expect(latest().sent).toEqual([{ type: 'auth', token: 'next-token' }]);
  });

  it('should attempt nothing while the server is down and connect when it comes back', () => {
    const { api, connection } = create();
    connection.connect();

    api.changeAddress(null);
    rs.advanceTimersByTime(60_000);
    expect(sockets()).toHaveLength(1);
    expect(statuses.at(-1)).toBe('starting');
    expect(statuses).not.toContain('closed');

    api.changeAddress({ url: 'ws://127.0.0.1:4500', token: 'again' });
    expect(latest().url).toBe('ws://127.0.0.1:4500/ws');
  });

  it('should wait for the server to start when the page opens before it has an address', () => {
    const { api, connection } = create(fakeDesktopApi({ address: null }));
    expect(connection.hasAccessToken()).toBe(false);

    connection.connect();
    expect(sockets()).toHaveLength(0);
    expect(statuses).toEqual(['starting']);

    api.changeAddress({ url: 'ws://127.0.0.1:4317', token: 'late' });
    expect(latest().url).toBe('ws://127.0.0.1:4317/ws');
  });

  it('should go from starting to connecting without passing through closed when the address returns', () => {
    const { api, connection } = create();
    connection.connect();
    api.changeAddress(null);
    statuses.length = 0;

    api.changeAddress({ url: 'ws://127.0.0.1:4500', token: 'again' });

    expect(statuses).toEqual(['connecting']);
  });

  it('should tell the app once the connection is authenticated', () => {
    const { api, connection } = create();
    connection.connect();
    latest().onopen?.();
    expect(api.connected).toBe(0);

    latest().onmessage?.({ data: JSON.stringify({ type: 'auth.ok' }) });

    expect(api.connected).toBe(1);
  });

  it('should not reconnect on a new address after the page disconnected', () => {
    const { api, connection } = create();
    connection.connect();
    connection.disconnect();

    api.changeAddress({ url: 'ws://127.0.0.1:4400', token: 'next-token' });

    expect(sockets()).toHaveLength(1);
  });

  it('should forget the token the server refused and ask for one', () => {
    const { connection } = create();
    connection.connect();

    latest().onclose?.({ code: 4401 });

    expect(statuses.at(-1)).toBe('unauthorized');
    expect(connection.hasAccessToken()).toBe(false);
  });

  it('should hold the token it is given and the one it loads', () => {
    const { connection } = create(fakeDesktopApi({ address: null }));
    connection.setAccessToken('typed');
    expect(connection.hasAccessToken()).toBe(true);
  });
});
