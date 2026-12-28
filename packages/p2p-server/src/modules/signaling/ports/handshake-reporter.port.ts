import type { ConnectionPath } from '@agent-remote-control/protocol/signaling';


export type Handshake = {
  readonly id: string;
  readonly path: ConnectionPath;
};

export interface IHandshakeReporterPort {
  report(handshake: Handshake): void;
}

export const IHandshakeReporterPort = Symbol('IHandshakeReporterPort');
