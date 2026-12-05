import { PreviewBridge } from './preview-bridge.js';
import type { PreviewTunnelClient, PreviewRequestSink, PreviewSocketSink } from './preview-tunnel-client.js';


const ORIGIN = 'https://abc.preview.example.com';

class FakeWindow {
  readonly posted: { message: Record<string, unknown>; origin: string; transfer: Transferable[] }[] = [];

  postMessage(message: Record<string, unknown>, origin: string, transfer: Transferable[] = []): void {
    this.posted.push({ message, origin, transfer });
  }
}

class FakeTunnel {
  readonly requests: { id: number; head: unknown; body: Uint8Array | null; sink: PreviewRequestSink }[] = [];
  readonly sockets: { id: number; path: string; protocols: readonly string[]; sink: PreviewSocketSink }[] = [];
  readonly cancelled: number[] = [];
  readonly sent: [number, Uint8Array, boolean][] = [];
  readonly closed: [number, number, string][] = [];
  private next = 1;

  request(head: unknown, body: Uint8Array | null, sink: PreviewRequestSink): number {
    this.requests.push({ id: this.next, head, body, sink });
    return this.next++;
  }

  openSocket(path: string, protocols: readonly string[], sink: PreviewSocketSink): number {
    this.sockets.push({ id: this.next, path, protocols, sink });
    return this.next++;
  }

  cancel(id: number): void {
    this.cancelled.push(id);
  }

  sendSocketMessage(id: number, data: Uint8Array, binary: boolean): void {
    this.sent.push([id, data, binary]);
  }

  closeSocket(id: number, code: number, reason: string): void {
    this.closed.push([id, code, reason]);
  }
}

describe('PreviewBridge', () => {
  let relay: FakeWindow;
  let frame: FakeWindow;
  let tunnel: FakeTunnel;
  let relayReady: ReturnType<typeof rs.fn>;
  let bridge: PreviewBridge;

  const send = (source: FakeWindow | null, data: unknown, origin = ORIGIN) => bridge.handle({ source, origin, data } as unknown as MessageEvent);
  const fromRelay = (data: Record<string, unknown>, origin?: string) => send(relay, { arcPreview: 1, ...data }, origin);
  const fromFrame = (data: Record<string, unknown>, origin?: string) => send(frame, { arcPreview: 1, ...data }, origin);
  const request = (overrides: Record<string, unknown> = {}) => fromRelay({ type: 'request', id: 'r1', method: 'GET', path: '/', headers: [['accept', '*/*']], ...overrides });

  beforeEach(() => {
    relay = new FakeWindow();
    frame = new FakeWindow();
    tunnel = new FakeTunnel();
    relayReady = rs.fn();
    bridge = new PreviewBridge({
      previewOrigin: ORIGIN,
      tunnel: tunnel as unknown as PreviewTunnelClient,
      relayWindow: () => relay as unknown as Window,
      frameWindow: () => frame as unknown as Window,
      onRelayReady: relayReady,
    });
  });

  describe('what it accepts', () => {
    it('should tell when the relay page is ready', () => {
      fromRelay({ type: 'relay.ready' });

      expect(relayReady).toHaveBeenCalledOnce();
    });

    it.each([
      ['another origin', () => fromRelay({ type: 'relay.ready' }, 'https://evil.example.com')],
      ['a request from another origin', () => fromRelay({ type: 'request', id: 'r9', method: 'GET', path: '/', headers: [] }, 'https://evil.example.com')],
      ['a source that is neither frame', () => send(new FakeWindow(), { arcPreview: 1, type: 'relay.ready' })],
      ['no source', () => send(null, { arcPreview: 1, type: 'relay.ready' })],
      ['a message without the marker', () => send(relay, { type: 'relay.ready' })],
      ['something that is not an object', () => send(relay, 'relay.ready')],
      ['a message with no type', () => send(relay, { arcPreview: 1 })],
      ['a command of the web channel', () => send(relay, { arcPreview: 1, type: 'auth', token: 'x' })],
    ])('should drop %s', (_name, act) => {
      act();

      expect(relayReady).not.toHaveBeenCalled();
      expect(tunnel.requests).toEqual([]);
    });

    it('should not take a socket from the relay or a request from the visible frame', () => {
      fromRelay({ type: 'socket.open', id: 's1', path: '/', protocols: [] });
      fromFrame({ type: 'request', id: 'r1', method: 'GET', path: '/', headers: [] });
      fromFrame({ type: 'relay.ready' });

      expect(tunnel.sockets).toEqual([]);
      expect(tunnel.requests).toEqual([]);
      expect(relayReady).not.toHaveBeenCalled();
    });
  });

  describe('requests', () => {
    it('should send the request of the relay through the tunnel, body included', () => {
      request({ method: 'POST', body: new Uint8Array([1, 2]).buffer });

      expect(tunnel.requests).toHaveLength(1);
      expect(tunnel.requests[0].head).toEqual({ method: 'POST', path: '/', headers: [['accept', '*/*']] });
      expect([...tunnel.requests[0].body!]).toEqual([1, 2]);
    });

    it.each([
      ['an id of another shape', { id: 'x1' }],
      ['a method that is empty', { method: '' }],
      ['a method that is too long', { method: 'X'.repeat(17) }],
      ['a path that is empty', { path: '' }],
      ['a path that is too long', { path: `/${'a'.repeat(8192)}` }],
      ['headers that are not pairs of strings', { headers: [['a', 1]] }],
      ['headers that are not a list', { headers: 'accept: */*' }],
      ['too many headers', { headers: Array.from({ length: 201 }, () => ['a', 'b']) }],
      ['a body that is not bytes', { body: 'text' }],
    ])('should drop a request with %s', (_name, overrides) => {
      request(overrides);

      expect(tunnel.requests).toEqual([]);
    });

    it('should drop a request whose id is in use', () => {
      request();
      request();

      expect(tunnel.requests).toHaveLength(1);
    });

    it('should answer the relay with the head, the chunks and the end, then forget the request', () => {
      request();
      const { sink } = tunnel.requests[0];

      sink.onHead({ status: 200, statusText: 'OK', headers: [['a', 'b']], encoding: 'gzip' });
      sink.onChunk(new Uint8Array([5, 6]));
      sink.onEnd();
      request();

      expect(relay.posted.map(post => post.message.type)).toEqual(['response.head', 'response.chunk', 'response.end']);
      expect(relay.posted[0].message).toEqual({ arcPreview: 1, id: 'r1', type: 'response.head', status: 200, statusText: 'OK', headers: [['a', 'b']], encoding: 'gzip' });
      expect(new Uint8Array(relay.posted[1].message.bytes as ArrayBuffer)).toEqual(new Uint8Array([5, 6]));
      expect(relay.posted[1].transfer).toHaveLength(1);
      expect(relay.posted.every(post => post.origin === ORIGIN)).toBe(true);
      expect(tunnel.requests).toHaveLength(2);
    });

    it('should tell the relay about an error and forget the request', () => {
      request();

      tunnel.requests[0].sink.onError('Bad gateway', 502);
      request();

      expect(relay.posted[0].message).toEqual({ arcPreview: 1, id: 'r1', type: 'response.error', message: 'Bad gateway', status: 502 });
      expect(tunnel.requests).toHaveLength(2);
    });

    it('should cancel a request the relay cancels, once, and ignore a cancel it does not know', () => {
      request();

      fromRelay({ type: 'cancel', id: 'r1' });
      fromRelay({ type: 'cancel', id: 'r1' });
      fromRelay({ type: 'cancel', id: 7 });

      expect(tunnel.cancelled).toEqual([1]);
    });
  });

  describe('sockets', () => {
    const open = (overrides: Record<string, unknown> = {}) => fromFrame({ type: 'socket.open', id: 's1', path: '/?token=1', protocols: ['vite-hmr'], ...overrides });

    it('should open a socket of the visible frame through the tunnel', () => {
      open();

      expect(tunnel.sockets).toEqual([expect.objectContaining({ path: '/?token=1', protocols: ['vite-hmr'] })]);
    });

    it.each([
      ['an id of another shape', { id: 'r1' }],
      ['no id', { id: undefined }],
      ['an empty path', { path: '' }],
      ['a path that is too long', { path: `/${'a'.repeat(8192)}` }],
      ['protocols that are not a list', { protocols: 'x' }],
      ['too many protocols', { protocols: Array.from({ length: 9 }, () => 'p') }],
      ['protocols that are not strings', { protocols: [1] }],
    ])('should drop a socket with %s', (_name, overrides) => {
      open(overrides);

      expect(tunnel.sockets).toEqual([]);
    });

    it('should drop a socket whose id is in use', () => {
      open();
      open();

      expect(tunnel.sockets).toHaveLength(1);
    });

    it('should give the frame what the host sends: open, text, binary and close', () => {
      open();
      const { sink } = tunnel.sockets[0];

      sink.onOpened();
      sink.onMessage(new TextEncoder().encode('hi'), false);
      sink.onMessage(new Uint8Array([9]), true);
      sink.onClose(1001, 'away');
      open();

      expect(frame.posted.map(post => post.message.type)).toEqual(['socket.opened', 'socket.message', 'socket.message', 'socket.close']);
      expect(frame.posted[1].message).toMatchObject({ binary: false, data: 'hi' });
      expect(new Uint8Array(frame.posted[2].message.data as ArrayBuffer)).toEqual(new Uint8Array([9]));
      expect(frame.posted[3].message).toMatchObject({ code: 1001, reason: 'away' });
      expect(tunnel.sockets).toHaveLength(2);
    });

    it('should send text and binary messages and the close of the frame to the host', () => {
      open();

      fromFrame({ type: 'socket.send', id: 's1', binary: false, data: 'ping' });
      fromFrame({ type: 'socket.send', id: 's1', binary: true, data: new Uint8Array([4]).buffer });
      fromFrame({ type: 'socket.send', id: 's1', binary: false, data: new Uint8Array([4]).buffer });
      fromFrame({ type: 'socket.send', id: 's1', binary: true, data: 'text' });
      fromFrame({ type: 'socket.send', id: 's1', binary: false, data: 'x'.repeat(200 * 1024 + 1) });
      fromFrame({ type: 'socket.send', id: 's1', data: 'no kind' });
      fromFrame({ type: 'socket.close', id: 's1', code: 4000, reason: 'bye' });
      fromFrame({ type: 'socket.close', id: 's1' });

      expect(tunnel.sent.map(([id, data, binary]) => [id, [...data], binary])).toEqual([[1, [...new TextEncoder().encode('ping')], false], [1, [4], true]]);
      expect(tunnel.closed).toEqual([[1, 4000, 'bye'], [1, 1000, '']]);
    });

    it('should ignore what it receives for a socket it does not hold', () => {
      fromFrame({ type: 'socket.send', id: 's9', binary: false, data: 'x' });
      fromFrame({ type: 'socket.close', id: 's9' });
      fromFrame({ type: 'unknown', id: 's9' });

      expect(tunnel.sent).toEqual([]);
      expect(tunnel.closed).toEqual([]);
    });
  });

  it('should cancel everything in flight when it is disposed', () => {
    request();
    fromFrame({ type: 'socket.open', id: 's1', path: '/', protocols: [] });

    bridge.dispose();
    fromRelay({ type: 'cancel', id: 'r1' });

    expect(tunnel.cancelled).toEqual([1, 2]);
  });
});
