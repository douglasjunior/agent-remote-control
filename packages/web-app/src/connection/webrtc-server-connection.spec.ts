import { toFrames } from '@agent-remote-control/protocol/data-channel-frames';
import { encodeFingerprint } from '@agent-remote-control/protocol/fingerprint';
import { PROTOCOL_VERSION } from '@agent-remote-control/protocol/protocol-version';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { sessionProof } from '@agent-remote-control/protocol/session-proof';

import { AccessTokenStore } from './access-token-store.js';
import type { ConnectionStatus, ConnectionTransport } from './server-connection.js';
import { classifyPath, WebRtcServerConnection } from './webrtc-server-connection.js';


const INSTANCE = '0123456789abcdef0123';
const HEX = Array.from({ length: 32 }, (_, index) => index.toString(16).padStart(2, '0').toUpperCase()).join(':');
const OTHER_HEX = HEX.replace('00', 'FF');
const STUN = { urls: ['stun:stun.example.com:3478'] };
const iceServers = [
  STUN,
  { urls: ['stun:turn.example.com:3478', 'turn:turn.example.com:3478?transport=udp', 'turns:turn.example.com:5349'], username: 'u', credential: 'c' },
];
const answerSdp = (hex = HEX) => `v=0\r\na=fingerprint:sha-256 ${hex}\r\n`;
const BROWSER_HEX = HEX.replace('00', 'AA');
const OFFER_SDP = answerSdp(BROWSER_HEX);
const CERTIFICATE = { kind: 'certificate' };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

class FakeSignalingSocket {
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static instances: FakeSignalingSocket[] = [];
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((message: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  readonly sent: unknown[] = [];

  constructor(readonly url: string) {
    FakeSignalingSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(JSON.parse(data));
  }

  close() {
    this.readyState = 3;
  }

  open() {
    this.readyState = 1;
    this.onopen?.();
  }

  receive(data: unknown) {
    this.onmessage?.({ data: typeof data === 'string' ? data : JSON.stringify(data) });
  }

  serverClose() {
    this.readyState = 3;
    this.onclose?.();
  }
}

class FakeDataChannel {
  readyState = 'connecting';
  readonly sent: unknown[] = [];
  binaryType = 'blob';
  onopen: (() => void) | null = null;
  onmessage: ((message: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(readonly label: string) {}

  send(data: unknown) {
    this.sent.push(data);
  }

  close() {
    this.readyState = 'closed';
  }

  open() {
    this.readyState = 'open';
    this.onopen?.();
  }

  receiveBinary(bytes: ArrayBuffer) {
    this.onmessage?.({ data: bytes });
  }

  receive(event: unknown) {
    toFrames(JSON.stringify(event)).forEach(frame => this.onmessage?.({ data: frame }));
  }
}

class FakePeerConnection {
  static instances: FakePeerConnection[] = [];
  static failOffer = false;
  static offerSdp = OFFER_SDP;
  static failCertificate = false;
  connectionState = 'new';
  channel?: FakeDataChannel;
  readonly channels: FakeDataChannel[] = [];
  remote?: unknown;
  local?: unknown;
  readonly candidates: unknown[] = [];
  closed = false;
  stats = new Map<string, unknown>();
  onicecandidate: ((event: { candidate: { candidate: string; sdpMid: string | null } | null }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;

  constructor(readonly config: unknown) {
    FakePeerConnection.instances.push(this);
  }

  static async generateCertificate(algorithm: unknown) {
    if (FakePeerConnection.failCertificate) {
      throw new Error('no certificate');
    }
    expect(algorithm).toEqual({ name: 'ECDSA', namedCurve: 'P-256' });
    return CERTIFICATE;
  }

  createDataChannel(label: string) {
    const channel = new FakeDataChannel(label);
    this.channel = channel;
    this.channels.push(channel);
    return channel;
  }

  async createOffer() {
    if (FakePeerConnection.failOffer) {
      throw new Error('no offer');
    }
    return { type: 'offer', sdp: FakePeerConnection.offerSdp };
  }

  async setLocalDescription(description: unknown) {
    this.local = description;
  }

  async setRemoteDescription(description: unknown) {
    this.remote = description;
  }

  async addIceCandidate(candidate: unknown) {
    this.candidates.push(candidate);
  }

  async getStats() {
    return this.stats;
  }

  close() {
    this.closed = true;
  }

  changeState(state: string) {
    this.connectionState = state;
    this.onconnectionstatechange?.();
  }
}

describe('WebRtcServerConnection', () => {
  let connection: WebRtcServerConnection;
  let statuses: ConnectionStatus[];
  let transports: ConnectionTransport[];
  let events: ServerEvent[];

  const socket = () => FakeSignalingSocket.instances.at(-1)!;
  const peer = () => FakePeerConnection.instances.at(-1)!;
  const flush = () => rs.advanceTimersByTimeAsync(0);

  /** Opens the signaling socket and waits for the browser's proof, which WebCrypto computes off the timers. */
  const request = async () => {
    connection.connect();
    socket().open();
    await rs.waitFor(() => expect(socket().sent.length > 0 || statuses.includes('closed')).toBe(true));
  };
  const accept = async (protocolVersion = PROTOCOL_VERSION) => {
    await request();
    socket().receive({ type: 'client.accepted', iceServers, protocolVersion });
    await flush();
  };
  const negotiate = async () => {
    await accept();
    socket().receive({ type: 'session.answer', sdp: answerSdp() });
    await flush();
  };
  const openChannel = async () => {
    await negotiate();
    peer().channel!.open();
    await flush();
  };

  beforeEach(() => {
    rs.useFakeTimers();
    rs.stubGlobal('WebSocket', FakeSignalingSocket);
    rs.stubGlobal('RTCPeerConnection', FakePeerConnection);
    FakeSignalingSocket.instances = [];
    FakePeerConnection.instances = [];
    FakePeerConnection.failOffer = false;
    FakePeerConnection.offerSdp = OFFER_SDP;
    FakePeerConnection.failCertificate = false;
    localStorage.clear();
    const tokens = new AccessTokenStore('arc.accessToken.remote');
    tokens.store('secret');
    connection = new WebRtcServerConnection(tokens, { instanceId: INSTANCE, fingerprint: encodeFingerprint(HEX) });
    statuses = [];
    transports = [];
    events = [];
    connection.onStatus(status => statuses.push(status));
    connection.onTransport(transport => transports.push(transport));
    connection.onEvent(event => events.push(event));
  });

  afterEach(() => {
    connection.disconnect();
    rs.useRealTimers();
    rs.unstubAllGlobals();
    rs.restoreAllMocks();
  });

  it('should ask the signaling server of the page for the instance, proving the token for a fresh certificate', async () => {
    await request();
    const fingerprint = encodeFingerprint(BROWSER_HEX);

    expect(connection.transport).toBe('webrtc');
    expect(socket().url).toBe(`ws://${location.host}/signal/client`);
    expect(socket().sent).toEqual([{ type: 'client.connect', instanceId: INSTANCE, fingerprint, proof: await sessionProof('secret', INSTANCE, fingerprint) }]);
    expect(FakePeerConnection.instances).toEqual([expect.objectContaining({ config: { certificates: [CERTIFICATE] }, closed: true })]);
  });

  it('should ask for the token again when the host rejects the proof, without retrying', async () => {
    await request();
    socket().receive({ type: 'client.rejected' });
    await flush();
    rs.advanceTimersByTime(60_000);

    expect(statuses).toEqual(['connecting', 'unauthorized']);
    expect(connection.hasAccessToken()).toBe(false);
    expect(FakeSignalingSocket.instances).toHaveLength(1);
  });

  it.each([
    [
      'the certificate cannot be made', () => {
        FakePeerConnection.failCertificate = true;
      },
    ],
    [
      'its offer announces no fingerprint', () => {
        FakePeerConnection.offerSdp = 'v=0\r\n';
      },
    ],
  ])('should retry with backoff when %s', async (_name, arrange) => {
    arrange();
    await request();

    expect(socket().sent).toEqual([]);
    expect(statuses.at(-1)).toBe('closed');
  });

  it('should use wss on https pages', () => {
    rs.stubGlobal('location', { protocol: 'https:', host: 'arc.example.com' });
    connection.connect();

    expect(socket().url).toBe('wss://arc.example.com/signal/client');
  });

  it('should offer a data channel with the ICE servers and send its candidates', async () => {
    await accept();
    peer().onicecandidate!({ candidate: { candidate: 'c1', sdpMid: '0' } });
    peer().onicecandidate!({ candidate: { candidate: 'c2', sdpMid: null } });
    peer().onicecandidate!({ candidate: null });

    expect(peer().config).toEqual({ iceServers: [STUN, { urls: ['stun:turn.example.com:3478'] }], certificates: [CERTIFICATE] });
    expect(peer().channel!.label).toBe('arc');
    expect(socket().sent.slice(1)).toEqual([
      { type: 'client.offer', sdp: OFFER_SDP },
      { type: 'client.candidate', candidate: 'c1', mid: '0' },
      { type: 'client.candidate', candidate: 'c2', mid: '0' },
    ]);
  });

  it.each([
    [
      'opens no channel in time', async () => {
        rs.advanceTimersByTime(7_999);
        expect(statuses.at(-1)).toBe('connecting');
        rs.advanceTimersByTime(1);
      },
    ],
    ['fails to connect', async () => peer().changeState('failed')],
  ])('should take the TURN relay, from then on, once an attempt without it %s', async (_name, fail) => {
    await accept();
    await fail();
    expect(statuses.at(-1)).toBe('closed');
    rs.advanceTimersByTime(500);
    socket().open();
    await rs.waitFor(() => expect(socket().sent).toHaveLength(1));
    socket().receive({ type: 'client.accepted', iceServers, protocolVersion: PROTOCOL_VERSION });
    await flush();
    rs.advanceTimersByTime(60_000);

    expect(peer().config).toEqual({ iceServers, certificates: [CERTIFICATE] });
    expect(statuses.at(-1)).toBe('connecting');
  });

  it('should retry without the relay when a connection that was open fails', async () => {
    await openChannel();
    peer().changeState('failed');
    rs.advanceTimersByTime(500);
    socket().open();
    await rs.waitFor(() => expect(socket().sent).toHaveLength(1));
    socket().receive({ type: 'client.accepted', iceServers, protocolVersion: PROTOCOL_VERSION });
    await flush();

    expect(statuses).toEqual(['connecting', 'closed', 'connecting']);
    expect(peer().config).toEqual({ iceServers: [STUN, { urls: ['stun:turn.example.com:3478'] }], certificates: [CERTIFICATE] });
  });

  it('should keep going without the relay once the channel opens in time', async () => {
    await openChannel();
    rs.advanceTimersByTime(60_000);
    peer().channel!.receive({ type: 'auth.ok' });

    expect(statuses.at(-1)).toBe('open');
  });

  it('should take the pinned answer and the candidates of the host', async () => {
    await negotiate();
    socket().receive({ type: 'session.candidate', candidate: 'c3', mid: '0' });
    await flush();

    expect(peer().remote).toEqual({ type: 'answer', sdp: answerSdp() });
    expect(peer().candidates).toEqual([{ candidate: 'c3', sdpMid: '0' }]);
  });

  it('should authenticate over the open channel, leave the signaling server and exchange framed messages', async () => {
    await openChannel();
    const channel = peer().channel!;

    expect(socket().readyState).toBe(3);
    expect(channel.sent).toEqual(['0/1\n{"type":"auth","token":"secret"}']);
    channel.receive({ type: 'auth.ok' });
    channel.receive({ type: 'conversation.list', conversations: [] });
    connection.send({ type: 'turn.cancel', conversationId: 'c'.repeat(20_000) });
    peer().onicecandidate!({ candidate: { candidate: 'late', sdpMid: '0' } });

    expect(statuses).toEqual(['connecting', 'open']);
    expect(events).toEqual([{ type: 'conversation.list', conversations: [] }]);
    expect(channel.sent.slice(1)).toEqual(toFrames(JSON.stringify({ type: 'turn.cancel', conversationId: 'c'.repeat(20_000) })));
    expect(socket().sent.at(-1)).not.toEqual(expect.objectContaining({ candidate: 'late' }));
  });

  it('should keep the connection while a message longer than the heartbeat timeout arrives frame by frame', async () => {
    await openChannel();
    const channel = peer().channel!;
    channel.receive({ type: 'auth.ok' });
    const frames = toFrames(JSON.stringify({ type: 'conversation.list', conversations: [] }), 8);

    for (const frame of frames) {
      rs.advanceTimersByTime(4_000);
      channel.onmessage?.({ data: frame });
    }

    expect(frames.length * 4_000).toBeGreaterThan(20_000);
    expect(statuses).toEqual(['connecting', 'open']);
    expect(events).toEqual([{ type: 'conversation.list', conversations: [] }]);
  });

  it('should authenticate immediately and announce the path once before closing signaling', async () => {
    await negotiate();
    const { promise, resolve } = deferred<Map<string, unknown>>();
    const stats = rs.spyOn(peer(), 'getStats').mockReturnValue(promise);
    const close = rs.spyOn(socket(), 'close').mockImplementation(() => {
      expect(socket().sent.at(-1)).toEqual({ type: 'client.connected', path: 'direct' });
      socket().readyState = 3;
    });
    peer().channel!.open();
    peer().channel!.open();

    expect(peer().channel!.sent).toEqual(['0/1\n{"type":"auth","token":"secret"}']);
    expect(socket().readyState).toBe(FakeSignalingSocket.OPEN);
    expect(stats).toHaveBeenCalledTimes(1);

    resolve(peer().stats);
    await flush();
    connection.disconnect();
    await rs.advanceTimersByTimeAsync(1_000);

    expect(close).toHaveBeenCalledTimes(1);
    expect(socket().sent.filter(signal => (signal as { type: string }).type === 'client.connected')).toHaveLength(1);
  });

  it('should close signaling and keep the channel open if sending the announcement fails', async () => {
    await negotiate();
    rs.spyOn(socket(), 'send').mockImplementation(() => {
      throw new Error('signaling went away');
    });
    peer().channel!.open();
    peer().channel!.receive({ type: 'auth.ok' });
    await flush();

    expect(socket().readyState).toBe(3);
    expect(statuses.at(-1)).toBe('open');
  });

  it('should announce an unknown path at the deadline when stats hang', async () => {
    await negotiate();
    const { promise, reject } = deferred<Map<string, unknown>>();
    rs.spyOn(peer(), 'getStats').mockReturnValue(promise);
    peer().channel!.open();
    peer().channel!.receive({ type: 'auth.ok' });

    await rs.advanceTimersByTimeAsync(999);
    expect(socket().readyState).toBe(FakeSignalingSocket.OPEN);
    await rs.advanceTimersByTimeAsync(1);
    expect(socket().readyState).toBe(3);
    expect(socket().sent.at(-1)).toEqual({ type: 'client.connected', path: 'unknown' });

    const sent = socket().sent.length;
    reject(new Error('late stats failure'));
    await flush();
    expect(socket().sent).toHaveLength(sent);
    expect(statuses.at(-1)).toBe('open');
  });

  it('should report TURN when relay stats arrive after announcing an unknown path', async () => {
    await negotiate();
    const { promise, resolve } = deferred<Map<string, unknown>>();
    const stats = rs.spyOn(peer(), 'getStats').mockReturnValue(promise);
    const close = rs.spyOn(socket(), 'close');
    peer().channel!.open();
    await rs.advanceTimersByTimeAsync(1_000);

    expect(socket().sent.at(-1)).toEqual({ type: 'client.connected', path: 'unknown' });
    expect(socket().readyState).toBe(3);
    expect(transports).toEqual([]);
    const sent = socket().sent.length;

    resolve(new Map<string, unknown>([
      ['p', { type: 'candidate-pair', id: 'p', selected: true, localCandidateId: 'l' }],
      ['l', { type: 'local-candidate', id: 'l', candidateType: 'relay' }],
    ]));
    await flush();

    expect(connection.transport).toBe('turn');
    expect(transports).toEqual(['turn']);
    expect(stats).toHaveBeenCalledTimes(1);
    expect(socket().sent).toHaveLength(sent);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('should announce an unknown path when stats fail and keep the channel open', async () => {
    await negotiate();
    peer().stats = new Map<string, unknown>([
      ['p', { type: 'candidate-pair', id: 'p', selected: true, localCandidateId: 'l' }],
      ['l', { type: 'local-candidate', id: 'l', candidateType: 'relay' }],
    ]);
    peer().channel!.open();
    await flush();
    expect(connection.transport).toBe('turn');
    connection.disconnect();

    await negotiate();
    rs.spyOn(peer(), 'getStats').mockRejectedValue(new Error('stats failed'));
    peer().channel!.open();
    peer().channel!.receive({ type: 'auth.ok' });
    await flush();

    expect(socket().sent.at(-1)).toEqual({ type: 'client.connected', path: 'unknown' });
    expect(socket().readyState).toBe(3);
    expect(statuses.at(-1)).toBe('open');
    expect(transports).toEqual(['turn']);
  });

  it('should announce once and clear the path deadline when the connection ends during the stats read', async () => {
    await negotiate();
    const { promise, resolve } = deferred<Map<string, unknown>>();
    rs.spyOn(peer(), 'getStats').mockReturnValue(promise);
    const close = rs.spyOn(socket(), 'close');
    peer().channel!.open();
    connection.disconnect();

    expect(rs.getTimerCount()).toBe(0);
    expect(socket().readyState).toBe(3);
    expect(socket().sent.at(-1)).toEqual({ type: 'client.connected', path: 'unknown' });
    const sent = socket().sent.length;

    resolve(peer().stats);
    await rs.advanceTimersByTimeAsync(1_000);

    expect(close).toHaveBeenCalledTimes(1);
    expect(socket().sent).toHaveLength(sent);
    expect(transports).toEqual([]);
  });

  it('should ignore late signals and pending signaling errors while reading the path', async () => {
    await negotiate();
    const stats = deferred<Map<string, unknown>>();
    const candidate = deferred<void>();
    const addCandidate = rs.spyOn(peer(), 'addIceCandidate').mockReturnValue(candidate.promise);
    rs.spyOn(peer(), 'getStats').mockReturnValue(stats.promise);
    socket().receive({ type: 'session.candidate', candidate: 'in-flight', mid: '0' });
    peer().channel!.open();
    peer().channel!.receive({ type: 'auth.ok' });
    expect(socket().readyState).toBe(FakeSignalingSocket.OPEN);

    socket().receive({ type: 'session.answer', sdp: answerSdp(OTHER_HEX) });
    socket().receive({ type: 'client.accepted', iceServers, protocolVersion: PROTOCOL_VERSION + 1 });
    socket().receive({ type: 'client.rejected' });
    socket().receive({ type: 'session.closed' });
    socket().receive({ type: 'session.candidate', candidate: 'late', mid: '0' });
    peer().onicecandidate!({ candidate: { candidate: 'local-late', sdpMid: '0' } });
    candidate.reject(new Error('in-flight candidate failed'));
    await flush();

    expect(addCandidate).toHaveBeenCalledTimes(1);
    expect(socket().sent.at(-1)).toEqual({ type: 'client.offer', sdp: OFFER_SDP });
    expect(statuses.at(-1)).toBe('open');
    stats.resolve(peer().stats);
    await flush();
    expect(socket().sent.at(-1)).toEqual({ type: 'client.connected', path: 'direct' });
    expect(socket().readyState).toBe(3);
  });

  it('should report a direct connection', async () => {
    await openChannel();

    expect(transports).toEqual([]);
    expect(connection.transport).toBe('webrtc');
  });

  it('should report a relay on the pair the transport selected', async () => {
    await negotiate();
    peer().stats = new Map<string, unknown>([
      ['t', { type: 'transport', id: 't', selectedCandidatePairId: 'p' }],
      ['p', { type: 'candidate-pair', id: 'p', localCandidateId: 'l', remoteCandidateId: 'r' }],
      ['l', { type: 'local-candidate', id: 'l', candidateType: 'host' }],
      ['r', { type: 'remote-candidate', id: 'r', candidateType: 'relay' }],
    ]);
    peer().channel!.open();
    await flush();

    expect(transports).toEqual(['turn']);
    expect(socket().sent.at(-1)).toEqual({ type: 'client.connected', path: 'relay' });
  });

  it('should report a relay on the pair flagged selected', async () => {
    await negotiate();
    peer().stats = new Map<string, unknown>([
      ['p', { type: 'candidate-pair', id: 'p', selected: true, localCandidateId: 'l' }],
      ['l', { type: 'local-candidate', id: 'l', candidateType: 'relay' }],
    ]);
    peer().channel!.open();
    await flush();

    expect(transports).toEqual(['turn']);
  });

  describe('classifyPath and the path of a connection', () => {
    const pairOf = (local: Record<string, unknown>, remote: Record<string, unknown>) => new Map<string, unknown>([
      ['t', { type: 'transport', id: 't', selectedCandidatePairId: 'p' }],
      ['p', { type: 'candidate-pair', id: 'p', localCandidateId: 'l', remoteCandidateId: 'r' }],
      ['l', { type: 'local-candidate', id: 'l', ...local }],
      ['r', { type: 'remote-candidate', id: 'r', ...remote }],
    ]) as unknown as RTCStatsReport;

    it.each([
      ['two direct candidates', { candidateType: 'host', address: '10.0.0.2' }, { candidateType: 'srflx', address: '1.2.3.4' }, 'direct'],
      ['a relay on the remote end', { candidateType: 'host', address: '10.0.0.2' }, { candidateType: 'relay', address: '5.6.7.8' }, 'relay'],
      ['a relay on the local end, whatever the other one', { candidateType: 'relay' }, { candidateType: 'prflx' }, 'relay'],
      ['a peer-reflexive candidate with no address', { candidateType: 'prflx' }, { candidateType: 'host', address: '10.0.0.3' }, 'unknown'],
      ['a peer-reflexive candidate with an ip and no address', { candidateType: 'prflx', ip: '10.0.0.4' }, { candidateType: 'host', address: '10.0.0.3' }, 'direct'],
      ['a host candidate with no address, the name mDNS hides it behind', { candidateType: 'host' }, { candidateType: 'srflx', address: '1.2.3.4' }, 'direct'],
    ] as const)('should classify %s', (_name, local, remote, expected) => {
      expect(classifyPath(pairOf(local, remote))).toBe(expected);
    });

    it('should call a connection with no selected pair direct', () => {
      expect(classifyPath(new Map() as unknown as RTCStatsReport)).toBe('direct');
    });
  });

  describe('a preview channel', () => {
    const openPreview = async () => {
      await negotiate();
      const handlers = { onOpen: rs.fn(), onFrame: rs.fn(), onClose: rs.fn(), onPath: rs.fn() };
      const channel = connection.openPreviewChannel(handlers);
      const previewChannel = peer().channels.at(-1)!;
      return { handlers, channel, previewChannel };
    };

    it('should open an arc-preview data channel on the existing peer connection without a second negotiation', async () => {
      await negotiate();
      const peersBefore = FakePeerConnection.instances.length;
      const channel = connection.openPreviewChannel({ onOpen: rs.fn(), onFrame: rs.fn(), onClose: rs.fn(), onPath: rs.fn() });
      const previewChannel = peer().channels.at(-1)!;
      channel.close();

      expect(FakePeerConnection.instances).toHaveLength(peersBefore);
      expect(previewChannel).toMatchObject({ label: 'arc-preview', binaryType: 'arraybuffer' });
    });

    it('should close immediately when there is no active peer connection or before offer', async () => {
      const noPeerHandlers = { onOpen: rs.fn(), onFrame: rs.fn(), onClose: rs.fn(), onPath: rs.fn() };
      const noPeerChannel = connection.openPreviewChannel(noPeerHandlers);
      noPeerChannel.send(new Uint8Array([1]));
      noPeerChannel.close();
      await flush();
      expect(noPeerHandlers.onClose).toHaveBeenCalledWith('closed');

      connection.connect();
      const earlyHandlers = { onOpen: rs.fn(), onFrame: rs.fn(), onClose: rs.fn(), onPath: rs.fn() };
      const earlyChannel = connection.openPreviewChannel(earlyHandlers);
      earlyChannel.send(new Uint8Array([1]));
      earlyChannel.close();
      await flush();
      expect(earlyHandlers.onClose).toHaveBeenCalledWith('closed');

      socket().open();
      await rs.waitFor(() => expect(socket().sent.length).toBeGreaterThan(0));
      socket().receive({ type: 'client.accepted', iceServers, protocolVersion: PROTOCOL_VERSION });
      await flush();
      peer().changeState('failed');
      await flush();
      const endedHandlers = { onOpen: rs.fn(), onFrame: rs.fn(), onClose: rs.fn(), onPath: rs.fn() };
      connection.openPreviewChannel(endedHandlers);
      await flush();
      expect(endedHandlers.onClose).toHaveBeenCalledWith('closed');
    });

    it('should send binary frames while open and hand the binary messages of the host over, keeping the web channel quiet', async () => {
      const { handlers, channel, previewChannel } = await openPreview();
      channel.send(new Uint8Array([1]));
      previewChannel.open();
      await flush();
      channel.send(new Uint8Array([2, 3]));
      previewChannel.receiveBinary(new Uint8Array([4]).buffer);
      previewChannel.onmessage!({ data: 'ignored-text' });

      expect(handlers.onOpen).toHaveBeenCalledOnce();
      expect(previewChannel.sent).toEqual([new Uint8Array([2, 3])]);
      expect(handlers.onFrame).toHaveBeenCalledWith(new Uint8Array([4]).buffer);
      expect(transports).toEqual([]);
    });

    it('should report what the selected pair says about the path', async () => {
      const { handlers, previewChannel } = await openPreview();
      peer().stats = new Map<string, unknown>([
        ['t', { type: 'transport', id: 't', selectedCandidatePairId: 'p' }],
        ['p', { type: 'candidate-pair', id: 'p', localCandidateId: 'l', remoteCandidateId: 'r' }],
        ['l', { type: 'local-candidate', id: 'l', candidateType: 'prflx' }],
        ['r', { type: 'remote-candidate', id: 'r', candidateType: 'host', address: '10.0.0.3' }],
      ]);
      previewChannel.open();
      await flush();

      expect(handlers.onPath).toHaveBeenCalledWith('unknown');
    });

    it('should close the preview channel without closing the peer connection', async () => {
      const { handlers, channel, previewChannel } = await openPreview();
      previewChannel.open();
      await flush();

      previewChannel.onclose!();
      previewChannel.onerror!();
      channel.close();

      expect(handlers.onClose).toHaveBeenCalledTimes(1);
      expect(handlers.onClose).toHaveBeenCalledWith('closed');
      expect(peer().closed).toBe(false);
    });

    it('should ignore open and stats callbacks after the preview channel was closed', async () => {
      const { handlers, channel, previewChannel } = await openPreview();
      channel.close();
      previewChannel.open();
      await flush();

      expect(handlers.onOpen).not.toHaveBeenCalled();
      expect(handlers.onPath).not.toHaveBeenCalled();
    });

    it('should clear the active peer when disconnect is called', async () => {
      await negotiate();
      connection.disconnect();

      const handlers = { onOpen: rs.fn(), onFrame: rs.fn(), onClose: rs.fn(), onPath: rs.fn() };
      connection.openPreviewChannel(handlers);
      await flush();

      expect(handlers.onClose).toHaveBeenCalledWith('closed');
    });
  });

  it('should refuse a host whose certificate is not the pinned one, without retrying', async () => {
    await accept();
    socket().receive({ type: 'session.answer', sdp: answerSdp(OTHER_HEX) });
    await flush();
    rs.advanceTimersByTime(60_000);

    expect(statuses).toEqual(['connecting', 'untrusted']);
    expect(peer().remote).toBeUndefined();
    expect(peer().closed).toBe(true);
    expect(FakeSignalingSocket.instances).toHaveLength(1);
  });

  it('should refuse a host of another protocol version, without retrying', async () => {
    await accept(PROTOCOL_VERSION + 1);
    rs.advanceTimersByTime(60_000);

    expect(statuses).toEqual(['connecting', 'incompatible']);
    expect(FakePeerConnection.instances).toHaveLength(1);
  });

  it.each([
    ['the host is offline', async () => socket().receive({ type: 'client.unavailable' })],
    ['the host gives up the session', async () => socket().receive({ type: 'session.closed' })],
    ['the signaling socket closes', async () => socket().serverClose()],
    ['the peer connection fails', async () => peer().changeState('failed')],
    [
      'the offer cannot be made', async () => {
        FakePeerConnection.failOffer = true;
        socket().receive({ type: 'client.accepted', iceServers, protocolVersion: PROTOCOL_VERSION });
      },
    ],
  ])('should retry with backoff when %s before the channel opens', async (_name, interrupt) => {
    await accept();
    await interrupt();
    await flush();

    expect(statuses.at(-1)).toBe('closed');
    rs.advanceTimersByTime(500);
    expect(FakeSignalingSocket.instances).toHaveLength(2);
  });

  it('should keep the channel when the signaling server goes away after it opens', async () => {
    await openChannel();
    socket().receive({ type: 'session.closed' });
    socket().serverClose();
    peer().changeState('connected');

    expect(statuses).toEqual(['connecting']);
  });

  it('should retry when the open channel closes', async () => {
    await openChannel();
    peer().channel!.onclose!();

    expect(statuses.at(-1)).toBe('closed');
    expect(peer().closed).toBe(true);
  });

  it('should drop invalid signals and close on invalid frames', async () => {
    const warn = rs.spyOn(console, 'warn').mockImplementation(() => undefined);
    await accept();
    socket().receive('not json');
    socket().receive({ type: 'unknown' });
    expect(statuses).toEqual(['connecting']);

    socket().receive({ type: 'session.answer', sdp: answerSdp() });
    await flush();
    peer().channel!.open();
    peer().channel!.onmessage!({ data: 'no header' });

    expect(warn).toHaveBeenCalledTimes(3);
    expect(statuses.at(-1)).toBe('closed');
  });

  it('should close everything on disconnect', async () => {
    await negotiate();
    const signaling = socket();
    const current = peer();
    connection.disconnect();
    current.channel!.onclose!();

    expect(signaling.readyState).toBe(3);
    expect(current.closed).toBe(true);
    expect(current.channel!.readyState).toBe('closed');
    expect(statuses.at(-1)).toBe('closed');
  });
});
