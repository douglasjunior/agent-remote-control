import { Inject, Injectable } from '@nestjs/common';

import { AccessTokenService } from '../../access-token/services/access-token.service.js';
import { ServerEnvironmentService } from '../../paths/services/server-environment.service.js';
import type { WayIn } from '../models/way-in.model.js';
import { IWayInPresenterPort } from '../ports/way-in-presenter.port.js';

import { WayInLinksService } from './way-in-links.service.js';


/**
 * Works out how to reach the web app (the remote link, the LAN URLs, the access token) and announces it to every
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
    private readonly links: WayInLinksService,
    @Inject(IWayInPresenterPort) private readonly presenters: readonly IWayInPresenterPort[],
  ) {}

  /** Records the link of remote access (null while it is off) and announces it once the server is ready. */
  async setRemoteLink(remoteLink: string | null): Promise<void> {
    this.remoteLink = remoteLink;
    await this.announceLatest();
  }

  /**
   * Called once the server listens and Nest has flushed its startup logs, so a terminal shows the banner below them.
   * Announces at once, without waiting for remote access, and again whenever the remote link or the LAN URLs change.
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
    const key = JSON.stringify([wayIn.lanUrls, wayIn.remoteLink]);
    if (key === this.shown) {
      return;
    }
    this.shown = key;
    for (const presenter of this.presenters) {
      await presenter.present(wayIn);
    }
  }

  private wayIn(remoteLink: string | null): WayIn {
    return {
      port: this.environment.port(),
      token: this.accessToken.token(),
      localUrl: this.links.localUrl(),
      lanUrls: this.links.lanUrls() ?? [],
      remoteLink,
    };
  }
}
