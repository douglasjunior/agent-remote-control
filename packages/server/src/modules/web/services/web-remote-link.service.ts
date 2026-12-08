import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { RemoteLinkService } from '../../remote/services/remote-link.service.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';


type RemoteLinkEvent = Extract<ServerEvent, { type: 'remote.link' }>;

/** The remote link as the web channel tells it: on request, and to every authenticated connection whenever it changes. */
@Injectable()
export class WebRemoteLinkService implements OnModuleInit, OnModuleDestroy {
  private unsubscribe?: () => void;

  constructor(
    private readonly remoteLink: RemoteLinkService,
    private readonly registry: WebConnectionRegistryService,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = this.remoteLink.onChange(() => this.registry.broadcast(this.event()));
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }

  event(): RemoteLinkEvent {
    return { type: 'remote.link', link: this.remoteLink.current() };
  }
}
