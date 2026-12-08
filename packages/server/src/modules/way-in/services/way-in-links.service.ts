import { Inject, Injectable } from '@nestjs/common';

import { AccessTokenService } from '../../access-token/services/access-token.service.js';
import { ServerEnvironmentService } from '../../paths/services/server-environment.service.js';
import { ILanAddressPort } from '../ports/lan-address.port.js';


/** The port of the web app's dev and preview servers (`packages/web/rsbuild.config.ts`), which proxy to this server. */
const WEB_DEV_PORT = 5173;

/**
 * The links that open the web app already signed in, each carrying the access token. The server serves the built web
 * app on its own port when `WEB_STATIC_DIR` is set (Docker and the desktop app do); otherwise the page comes from the
 * web package's dev or preview server, which proxies the WebSocket back to this one.
 */
@Injectable()
export class WayInLinksService {
  constructor(
    private readonly accessToken: AccessTokenService,
    private readonly environment: ServerEnvironmentService,
    @Inject(ILanAddressPort) private readonly lanAddress: ILanAddressPort,
  ) {}

  localUrl(): string {
    return this.urlAt('localhost');
  }

  /**
   * One link per LAN address of the machine, read at each call since the machine joins and leaves networks while the
   * server runs. Null while the server listens on loopback only, which no other device reaches.
   */
  lanUrls(): readonly string[] | null {
    if (this.environment.loopbackOnly()) {
      return null;
    }
    return this.lanAddress.addresses().map(address => this.urlAt(address));
  }

  private urlAt(host: string): string {
    const pagePort = this.environment.staticDirectory() ? this.environment.port() : WEB_DEV_PORT;
    return `http://${host}:${pagePort}/#token=${encodeURIComponent(this.accessToken.token())}`;
  }
}
