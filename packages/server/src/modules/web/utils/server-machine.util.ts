import type { IClientConnection } from '../ports/client-transport.port.js';


/** Whether the page of a connection runs on the server's machine: neither over remote access nor from another device of the network. */
export function isOnServerMachine(connection: Pick<IClientConnection, 'viaRemote' | 'fromNetwork'>): boolean {
  return !connection.viaRemote && !connection.fromNetwork;
}
