import type { ToClientSignal, ToHostSignal } from '@agent-remote-control/protocol/signaling';
import { createHash } from 'node:crypto';

import type { Handshake, IHandshakeReporterPort } from '../ports/handshake-reporter.port.js';
import { IceServersService } from '../services/ice-servers.service.js';
import { SignalingRegistryService } from '../services/signaling-registry.service.js';
import { FakeSignalingSocket } from '../testing/fake-signaling-socket.js';

import { RelayClientSignalUseCase } from './relay-client-signal.use-case.js';


describe('RelayClientSignalUseCase', () => {
  it('should report the hashed session id only once after the offer', () => {
    const registry = new SignalingRegistryService();
    const handshakes: Handshake[] = [];
    const reporter: IHandshakeReporterPort = {
      report: (handshake) => {
        handshakes.push(handshake);
      },
    };
    const useCase = new RelayClientSignalUseCase(registry, new IceServersService(), reporter);
    const id = '6f1c0f0e-1f53-4c1e-9d55-6bb1f6c2a1a7';
    const signal = { type: 'client.connected', path: 'direct' } as const;
    registry.setHost({ instanceId: 'instance', socket: new FakeSignalingSocket<ToHostSignal>(), protocolVersion: 3 });
    registry.addSession({
      id, instanceId: 'instance', client: new FakeSignalingSocket<ToClientSignal>(),
      fingerprint: 'fingerprint', state: 'accepted', candidates: 0,
    });

    expect(useCase.execute(id, signal)).toBe(false);
    expect(handshakes).toEqual([]);
    registry.updateSession(id, { state: 'offered' });

    expect(useCase.execute(id, signal)).toBe(true);
    expect(useCase.execute(id, signal)).toBe(false);
    expect(handshakes).toEqual([{ id: createHash('sha256').update(id).digest('hex'), path: 'direct' }]);
  });
});
