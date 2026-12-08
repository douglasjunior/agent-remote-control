import type { DesktopAddress, IArcDesktopApi } from '@agent-remote-control/protocol/desktop-api';

import type { TokenSource } from './access-token-store.js';
import { ChannelServerConnection, type ChannelHandlers, type ServerChannel } from './channel-server-connection.js';
import { openWebSocketChannel } from './websocket-server-connection.js';


/** The token the app's main process hands over: held in memory, since it changes whenever the server starts. */
class AddressTokenStore implements TokenSource {
  private token: string | null;

  constructor(address: DesktopAddress | null) {
    this.token = address?.token ?? null;
  }

  read(): string | null {
    return this.token;
  }

  /** No link brings this token: loading it is reading it. */
  readonly load = this.read;

  store(token: string): void {
    this.token = token;
  }

  clear(): void {
    this.token = null;
  }
}

/**
 * Reaches the server the desktop app runs, at the address the main process gives the renderer. The page is not served
 * by that server, so it has no address of its own to connect to. When the server restarts, on a new port and with a new
 * token, the connection moves to it; while it has no address, nothing is attempted and the status is `starting`.
 */
export class DesktopServerConnection extends ChannelServerConnection {
  private address: DesktopAddress | null;
  private wanted = false;

  constructor(api: IArcDesktopApi) {
    const address = api.address();
    super(new AddressTokenStore(address), 'websocket');
    this.address = address;
    api.onAddressChange(next => this.follow(next));
    this.onStatus(status => status === 'open' && api.reportConnected());
  }

  override connect(): void {
    this.wanted = true;
    if (this.address) {
      super.connect();
    } else {
      this.setStatus('starting');
    }
  }

  /**
   * The token comes from the main process alone, with every address, so the page never asks the person for one: after
   * an `unauthorized` it waits for the next address.
   */
  override hasAccessToken(): boolean {
    return true;
  }

  override disconnect(): void {
    this.wanted = false;
    super.disconnect();
  }

  protected openChannel(_token: string, handlers: ChannelHandlers): ServerChannel {
    return openWebSocketChannel(`${this.address!.url}/ws`, handlers);
  }

  private follow(next: DesktopAddress | null): void {
    this.address = next;
    this.stop(!this.wanted ? 'closed' : next ? 'connecting' : 'starting');
    if (next) {
      this.tokens.store(next.token);
      if (this.wanted) {
        super.connect();
      }
    }
  }
}
