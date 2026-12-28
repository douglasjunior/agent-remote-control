import { parseClientSignal, parseHostSignal, parseToClientSignal, parseToHostSignal, registrationPayload } from './signaling.js';


const instanceId = '0123456789abcdef0123';
const fingerprint = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const proof = 'n4bQgYhMfWWaL-qgxVrQFaO_TxsrC4Is0V1sFbDvCgg';
const sessionId = '6f1c0f0e-1f53-4c1e-9d55-6bb1f6c2a1a7';
const source = 'AAECAwQFBgcICQoLDA0ODw';
const iceServers = [{ urls: ['stun:stun.example.com:3478'] }, { urls: ['turn:turn.example.com:3478'], username: 'u', credential: 'c' }];

describe('signaling', () => {
  it.each([
    { type: 'host.register', instanceId, certificate: 'MIIB', signature: 'c2ln', protocolVersion: 1 },
    { type: 'host.accept', sessionId },
    { type: 'host.reject', sessionId },
    { type: 'host.answer', sessionId, sdp: 'v=0' },
    { type: 'host.candidate', sessionId, candidate: 'candidate:1', mid: '0' },
    { type: 'host.close', sessionId },
  ])('should accept the host signal $type', (signal) => {
    expect(parseHostSignal(signal)).toEqual({ ok: true, value: signal });
  });

  it.each([
    { type: 'host.challenge', nonce: 'n'.repeat(43) },
    { type: 'host.registered' },
    { type: 'session.request', sessionId, source, fingerprint, proof },
    { type: 'session.offer', sessionId, sdp: 'v=0', iceServers },
    { type: 'session.candidate', sessionId, candidate: 'candidate:1', mid: '0' },
    { type: 'session.closed', sessionId },
  ])('should accept the signal $type sent to a host', (signal) => {
    expect(parseToHostSignal(signal)).toEqual({ ok: true, value: signal });
  });

  it.each([
    { type: 'client.connect', instanceId, fingerprint, proof },
    { type: 'client.offer', sdp: 'v=0' },
    { type: 'client.candidate', candidate: 'candidate:1', mid: '0' },
    { type: 'client.connected', path: 'direct' },
    { type: 'client.connected', path: 'relay' },
    { type: 'client.connected', path: 'unknown' },
  ])('should accept the client signal $type', (signal) => {
    expect(parseClientSignal(signal)).toEqual({ ok: true, value: signal });
  });

  it.each([
    { type: 'client.accepted', iceServers, protocolVersion: 1 },
    { type: 'client.unavailable' },
    { type: 'client.rejected' },
    { type: 'session.answer', sdp: 'v=0' },
    { type: 'session.candidate', candidate: 'candidate:1', mid: '0' },
    { type: 'session.closed' },
  ])('should accept the signal $type sent to a client', (signal) => {
    expect(parseToClientSignal(signal)).toEqual({ ok: true, value: signal });
  });

  it.each([
    ['an instance id that is not hex', parseHostSignal, { type: 'host.register', instanceId: 'ZZ', certificate: 'c', signature: 's', protocolVersion: 1 }],
    ['a fingerprint that is not base64url', parseClientSignal, { type: 'client.connect', instanceId, fingerprint: 'AB:CD', proof }],
    ['a proof that is not an HMAC', parseClientSignal, { type: 'client.connect', instanceId, fingerprint, proof: 'short' }],
    ['a session request without a source', parseToHostSignal, { type: 'session.request', sessionId, fingerprint, proof }],
    ['a short nonce', parseToHostSignal, { type: 'host.challenge', nonce: 'n' }],
    ['a session id that is not a uuid', parseHostSignal, { type: 'host.close', sessionId: '1' }],
    ['a connection report with an invalid path', parseClientSignal, { type: 'client.connected', path: 'turn' }],
    ['a connection report without a path', parseClientSignal, { type: 'client.connected' }],
    ['a connection report sent to a host', parseToHostSignal, { type: 'client.connected', path: 'direct' }],
    ['an unknown type', parseClientSignal, { type: 'client.other' }],
    ['an empty SDP', parseToClientSignal, { type: 'session.answer', sdp: '' }],
    ['an ICE server without urls', parseToHostSignal, { type: 'session.offer', sessionId, sdp: 'v=0', iceServers: [{ urls: [] }] }],
  ])('should refuse %s', (_name, parse, signal) => {
    expect(parse(signal)).toMatchObject({ ok: false });
  });

  it('should bind the registration payload to the nonce', () => {
    expect(registrationPayload('nonce-1')).toBe('arc-host-register:nonce-1');
  });
});
