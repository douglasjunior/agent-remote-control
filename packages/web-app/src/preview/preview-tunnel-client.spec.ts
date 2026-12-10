import {
  decodePreviewFrame,
  encodePreviewAck,
  encodePreviewFrame,
  PREVIEW_CHUNK_BYTES,
  PREVIEW_FRAME_TYPES as FRAME,
  PREVIEW_WINDOW_BYTES,
  type PreviewFrame,
  type PreviewFrameType,
} from '@agent-remote-control/protocol/preview-frames';

import type { IPreviewChannel } from '../connection/server-connection.js';

import { PreviewTunnelClient } from './preview-tunnel-client.js';


class FakeChannel implements IPreviewChannel {
  readonly sent: PreviewFrame[] = [];
  closed = false;

  send(frame: Uint8Array): void {
    this.sent.push(decodePreviewFrame(frame)!);
  }

  close(): void {
    this.closed = true;
  }

  types(requestId?: number): PreviewFrameType[] {
    return this.sent.filter(frame => requestId === undefined || frame.requestId === requestId).map(frame => frame.type);
  }

  json(type: PreviewFrameType): unknown[] {
    return this.sent.filter(frame => frame.type === type).map(frame => JSON.parse(new TextDecoder().decode(frame.payload)));
  }
}

const buffer = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
const fromHost = (type: PreviewFrameType, requestId: number, payload?: Uint8Array | object) => buffer(encodePreviewFrame(type, requestId, payload));
const HEAD = { status: 200, statusText: 'OK', headers: [['content-type', 'text/plain']], encoding: 'identity' };

describe('PreviewTunnelClient', () => {
  let channel: FakeChannel;
  let events: { onReady: ReturnType<typeof rs.fn>; onRefused: ReturnType<typeof rs.fn> };
  let client: PreviewTunnelClient;

  const sink = () => ({ onHead: rs.fn(), onChunk: rs.fn(), onEnd: rs.fn(), onError: rs.fn() });
  const socketSink = () => ({ onOpened: rs.fn(), onMessage: rs.fn(), onClose: rs.fn() });

  beforeEach(() => {
    channel = new FakeChannel();
    events = { onReady: rs.fn(), onRefused: rs.fn() };
    client = new PreviewTunnelClient(channel, { project: 'shop', mode: 'bundled', service: 'web' }, events);
  });

  it('should name the preview when the channel opens and tell when the host serves it', () => {
    client.open();
    client.receive(fromHost(FRAME.ready, 0));

    expect(channel.json(FRAME.target)).toEqual([{ project: 'shop', mode: 'bundled', service: 'web' }]);
    expect(events.onReady).toHaveBeenCalledOnce();
  });

  it('should tell when the host refuses the connection, with its message and status', () => {
    client.receive(fromHost(FRAME.error, 0, { message: 'Preview needs a direct connection', status: 403 }));
    client.receive(fromHost(FRAME.error, 0, new TextEncoder().encode('not json')));

    expect(events.onRefused).toHaveBeenNthCalledWith(1, 'Preview needs a direct connection', 403);
    expect(events.onRefused).toHaveBeenNthCalledWith(2, 'The preview failed.', undefined);
  });

  it('should send a request and give its answer to the sink, acknowledging the body it consumed', () => {
    const request = sink();
    const id = client.request({ method: 'GET', path: '/', headers: [] }, null, request);

    client.receive(fromHost(FRAME.response, id, HEAD));
    client.receive(fromHost(FRAME.responseBody, id, new Uint8Array(PREVIEW_CHUNK_BYTES + 1)));
    client.receive(fromHost(FRAME.responseEnd, id));

    expect(channel.types(id)).toEqual([FRAME.request, FRAME.requestEnd, FRAME.ack].slice(0, 2));
    expect(request.onHead).toHaveBeenCalledWith(HEAD);
    expect(request.onChunk).toHaveBeenCalledWith(new Uint8Array(PREVIEW_CHUNK_BYTES + 1));
    expect(request.onEnd).toHaveBeenCalledOnce();
    expect(channel.sent.filter(frame => frame.type === FRAME.ack)).toHaveLength(1);
  });

  it('should send a request body in chunks and wait for the window when it is full', async () => {
    const body = new Uint8Array(PREVIEW_WINDOW_BYTES + PREVIEW_CHUNK_BYTES);
    const id = client.request({ method: 'POST', path: '/upload', headers: [] }, body, sink());

    await rs.waitFor(() => expect(channel.types(id).filter(type => type === FRAME.requestBody).length).toBe(PREVIEW_WINDOW_BYTES / PREVIEW_CHUNK_BYTES));
    expect(channel.types(id)).not.toContain(FRAME.requestEnd);
    client.receive(buffer(encodePreviewAck(PREVIEW_WINDOW_BYTES)));
    await rs.waitFor(() => expect(channel.types(id)).toContain(FRAME.requestEnd));

    expect(channel.sent.filter(frame => frame.type === FRAME.requestBody).every(frame => frame.payload.length <= PREVIEW_CHUNK_BYTES)).toBe(true);
  });

  it('should stop sending the body of a request that was cancelled', async () => {
    const id = client.request({ method: 'POST', path: '/', headers: [] }, new Uint8Array(PREVIEW_WINDOW_BYTES * 2), sink());
    await rs.waitFor(() => expect(channel.types(id).length).toBeGreaterThan(2));

    client.cancel(id);
    client.cancel(id);
    client.receive(buffer(encodePreviewAck(PREVIEW_WINDOW_BYTES)));
    await Promise.resolve();
    await Promise.resolve();

    expect(channel.types(id).filter(type => type === FRAME.cancel)).toHaveLength(1);
    expect(channel.types(id)).not.toContain(FRAME.requestEnd);
  });

  it('should fail only the request an error names, and ignore frames of requests it forgot', () => {
    const first = sink();
    const second = sink();
    const a = client.request({ method: 'GET', path: '/a', headers: [] }, null, first);
    const b = client.request({ method: 'GET', path: '/b', headers: [] }, null, second);

    client.receive(fromHost(FRAME.error, a, { message: 'Bad gateway', status: 502 }));
    client.receive(fromHost(FRAME.responseBody, a, new Uint8Array(1)));
    client.receive(fromHost(FRAME.response, b, { nope: true }));
    client.receive(fromHost(FRAME.error, 99, { message: 'unknown' }));
    client.receive(fromHost(FRAME.responseEnd, 99));

    expect(first.onError).toHaveBeenCalledWith('Bad gateway', 502);
    expect(second.onHead).not.toHaveBeenCalled();
    expect(second.onError).not.toHaveBeenCalled();
  });

  it('should open a socket, carry messages both ways and report its close', async () => {
    const socket = socketSink();
    const id = client.openSocket('/?token=1', ['vite-hmr'], socket);
    client.receive(fromHost(FRAME.socketOpened, id));
    client.receive(fromHost(FRAME.socketMessage, id, new Uint8Array([0, 104, 105])));
    client.receive(fromHost(FRAME.socketMessage, id, new Uint8Array([1, 7])));
    client.receive(fromHost(FRAME.socketMessage, id, new Uint8Array()));
    client.sendSocketMessage(id, new Uint8Array([104]), false);
    await rs.waitFor(() => expect(channel.types(id)).toContain(FRAME.socketMessage));
    client.closeSocket(id, 1000, 'bye');
    client.receive(fromHost(FRAME.socketClose, id, { code: 1001, reason: 'away' }));
    client.receive(fromHost(FRAME.socketClose, id, { code: 1001, reason: 'again' }));

    expect(channel.json(FRAME.socketOpen)).toEqual([{ path: '/?token=1', protocols: ['vite-hmr'] }]);
    expect(socket.onOpened).toHaveBeenCalledOnce();
    expect(socket.onMessage).toHaveBeenNthCalledWith(1, new Uint8Array([104, 105]), false);
    expect(socket.onMessage).toHaveBeenNthCalledWith(2, new Uint8Array([7]), true);
    expect(socket.onMessage).toHaveBeenCalledTimes(2);
    expect(channel.sent.find(frame => frame.type === FRAME.socketMessage)!.payload).toEqual(new Uint8Array([0, 104]));
    expect(channel.json(FRAME.socketClose)).toEqual([{ code: 1000, reason: 'bye' }]);
    expect(socket.onClose).toHaveBeenCalledOnce();
    expect(socket.onClose).toHaveBeenCalledWith(1001, 'away');
  });

  it('should read a socket close it cannot parse as abnormal and drop sends to a socket that is gone', () => {
    const socket = socketSink();
    const id = client.openSocket('/', [], socket);

    client.receive(fromHost(FRAME.socketClose, id, new Uint8Array([1])));
    client.sendSocketMessage(id, new Uint8Array([1]), true);
    client.closeSocket(id, 1000, '');
    client.cancel(id);

    expect(socket.onClose).toHaveBeenCalledWith(1006, '');
    expect(channel.types(id)).toEqual([FRAME.socketOpen]);
  });

  it('should cancel an open socket', () => {
    const id = client.openSocket('/', [], socketSink());

    client.cancel(id);

    expect(channel.types(id)).toEqual([FRAME.socketOpen, FRAME.cancel]);
  });

  it('should time the probe from the request to the end of the answer', async () => {
    let time = 100;
    const probing = client.probe(() => time);
    const probe = channel.sent.find(frame => frame.type === FRAME.request)!;
    client.receive(fromHost(FRAME.response, probe.requestId, HEAD));
    client.receive(fromHost(FRAME.responseBody, probe.requestId, new Uint8Array(10)));
    time = 125;
    client.receive(fromHost(FRAME.responseEnd, probe.requestId));

    await expect(probing).resolves.toBe(25);
    expect(channel.json(FRAME.request)).toEqual([{ method: 'GET', path: '/__arc/probe', headers: [] }]);
  });

  it('should reject a probe the host fails, and time with the real clock by default', async () => {
    const probing = client.probe();
    client.receive(fromHost(FRAME.error, channel.sent[0].requestId, { message: 'no' }));

    await expect(probing).rejects.toThrow('no');
    const timed = client.probe();
    client.receive(fromHost(FRAME.responseEnd, channel.sent.at(-1)!.requestId));
    await expect(timed).resolves.toBeGreaterThanOrEqual(0);
  });

  it('should fail what waits and close the channel when it closes, once', () => {
    const request = sink();
    const socket = socketSink();
    client.request({ method: 'GET', path: '/', headers: [] }, null, request);
    client.openSocket('/', [], socket);

    client.close();
    client.close();
    client.receive(fromHost(FRAME.ready, 0));

    expect(request.onError).toHaveBeenCalledWith('The preview connection closed.');
    expect(socket.onClose).toHaveBeenCalledWith(1006, 'The preview connection closed.');
    expect(channel.closed).toBe(true);
    expect(events.onReady).not.toHaveBeenCalled();
  });

  it('should ignore bytes that are not a frame and frames the host does not send', () => {
    client.receive(new Uint8Array([200, 1]).buffer);
    client.receive(fromHost(FRAME.request, 1, {}));

    expect(events.onReady).not.toHaveBeenCalled();
    expect(channel.sent).toEqual([]);
  });

  it('should wrap its request ids around after the largest one', () => {
    (client as unknown as { nextId: number }).nextId = 0xffff_ffff;

    const last = client.request({ method: 'GET', path: '/', headers: [] }, null, sink());
    const next = client.request({ method: 'GET', path: '/', headers: [] }, null, sink());

    expect([last, next]).toEqual([0xffff_ffff, 1]);
  });
});
