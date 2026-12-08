import type { LanAccess } from '@agent-remote-control/protocol/lan-access';
import { Injectable } from '@nestjs/common';

import type { LanAccessRequester } from '../models/lan-access-requester.model.js';
import { WayInLinksService } from '../services/way-in-links.service.js';


/**
 * The links devices of the local network open, for a page on the server's machine only: each carries the access token,
 * and a page on another device has no business with it.
 */
@Injectable()
export class GetLanAccessUseCase {
  constructor(private readonly links: WayInLinksService) {}

  execute({ onServerMachine }: LanAccessRequester): LanAccess {
    if (!onServerMachine) {
      return { state: 'withheld' };
    }
    const links = this.links.lanUrls();
    return links === null ? { state: 'loopback' } : { state: 'network', links };
  }
}
