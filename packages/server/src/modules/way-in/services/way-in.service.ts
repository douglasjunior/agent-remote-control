import { Inject, Injectable } from '@nestjs/common';

import { AccessTokenService } from '../../access-token/services/access-token.service.js';
import { ServerEnvironmentService } from '../../paths/services/server-environment.service.js';
import type { WayIn } from '../models/way-in.model.js';
import { ILanAddressPort } from '../ports/lan-address.port.js';
import { IWayInPresenterPort } from '../ports/way-in-presenter.port.js';


/** The port of the web app's dev and preview servers (`packages/web/rsbuild.config.ts`), which proxy to this server. */
const WEB_DEV_PORT = 5173;

/**
 * Works out how to reach the web app (the remote link, the LAN URL, the access token) and announces it to every
 * presenter: once the server listens, then whenever the remote link changes. The token and the links never reach the
 * logs, since they let whoever has them run agents on this machine.
 */
@Injectable()
export class WayInService {
  /** Null until remote access reports a link, which it does when it is on and valid. */
  private remoteLink: string | null = null;
  private shown?: string;
  private ready = false;

  constructor(
    private readonly accessToken: AccessTokenService,
    private readonly environment: ServerEnvironmentService,
    @Inject(ILanAddressPort) private readonly lanAddress: ILanAddressPort,
    @Inject(IWayInPresenterPort) private readonly presenters: readonly IWayInPresenterPort[],
  ) {}

  /** Records the link of remote access (null while it is off) and announces it once the server is ready. */
  async setRemoteLink(remoteLink: string | null): Promise<void> {
    this.remoteLink = remoteLink;
    await this.announceLatest();
  }

  /**
   * Called once the server listens and Nest has flushed its startup logs, so a terminal shows the banner below them.
   * Announces at once, without waiting for remote access, and again whenever the remote link or the LAN URL changes.
   */
  async announce(): Promise<void> {
    this.ready = true;
    await this.announceLatest();
  }

  /** Nothing to announce while the web channel is off, which leaves no page to open. */
  private async announceLatest(): Promise<void> {
    if (!this.ready || !this.environment.webEnabled()) {
      return;
    }
    const wayIn = this.wayIn(this.remoteLink);
    const key = JSON.stringify([wayIn.lanUrl, wayIn.remoteLink]);
    if (key === this.shown) {
      return;
    }
    this.shown = key;
    for (const presenter of this.presenters) {
      await presenter.present(wayIn);
    }
  }

  /**
   * The server serves the built web app on its own port when `WEB_STATIC_DIR` is set (Docker and the desktop app do).
   * Otherwise the page comes from the web package's dev or preview server, which proxies the WebSocket back to this one.
   */
  private wayIn(remoteLink: string | null): WayIn {
    const token = this.accessToken.token();
    const port = this.environment.port();
    const pagePort = this.environment.staticDirectory() ? port : WEB_DEV_PORT;
    const urlAt = (host: string) => `http://${host}:${pagePort}/#token=${encodeURIComponent(token)}`;
    const lan = this.environment.loopbackOnly() ? null : this.lanAddress.current();
    return { port, token, localUrl: urlAt('localhost'), lanUrl: lan ? urlAt(lan) : null, remoteLink };
  }
}
