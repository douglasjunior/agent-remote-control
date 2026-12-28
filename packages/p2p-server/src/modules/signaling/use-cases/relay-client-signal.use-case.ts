import { sdpFingerprint } from '@agent-remote-control/protocol/fingerprint';
import { type ClientSignal, MAX_CANDIDATES_PER_SESSION } from '@agent-remote-control/protocol/signaling';
import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';

import { IHandshakeReporterPort } from '../ports/handshake-reporter.port.js';
import { IceServersService } from '../services/ice-servers.service.js';
import { SignalingRegistryService } from '../services/signaling-registry.service.js';


type NegotiationSignal = Exclude<ClientSignal, { type: 'client.connect' }>;

@Injectable()
export class RelayClientSignalUseCase {
  constructor(
    private readonly registry: SignalingRegistryService,
    private readonly iceServers: IceServersService,
    @Inject(IHandshakeReporterPort) private readonly reporter: IHandshakeReporterPort,
  ) {}

  /**
   * Hands the host of the session the browser's offer, once the host accepted the session and only when it announces
   * the certificate the browser proved its token for, then up to `MAX_CANDIDATES_PER_SESSION` candidates. After the
   * offer the browser can report an open channel once.
   */
  execute(sessionId: string, signal: NegotiationSignal): boolean {
    const session = this.registry.session(sessionId);
    const host = session && this.registry.host(session.instanceId);
    if (!session || !host) {
      return false;
    }
    if (signal.type === 'client.connected') {
      if (session.state !== 'offered') {
        return false;
      }
      this.registry.updateSession(sessionId, { state: 'connected' });
      this.reporter.report({ id: createHash('sha256').update(sessionId).digest('hex'), path: signal.path });
      return true;
    }
    if (signal.type === 'client.offer') {
      if (session.state !== 'accepted' || sdpFingerprint(signal.sdp) !== session.fingerprint) {
        return false;
      }
      this.registry.updateSession(sessionId, { state: 'offered' });
      host.socket.send({ type: 'session.offer', sessionId, sdp: signal.sdp, iceServers: this.iceServers.forHost() });
      return true;
    }
    if (session.state !== 'offered' || session.candidates >= MAX_CANDIDATES_PER_SESSION) {
      return false;
    }
    this.registry.updateSession(sessionId, { candidates: session.candidates + 1 });
    host.socket.send({ type: 'session.candidate', sessionId, candidate: signal.candidate, mid: signal.mid });
    return true;
  }
}
