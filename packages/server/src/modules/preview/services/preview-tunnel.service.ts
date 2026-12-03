import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { IPreviewBundlePort } from '../ports/preview-bundle.port.js';
import { IPreviewTransportPort } from '../ports/preview-transport.port.js';
import { IPreviewUpstreamPort } from '../ports/preview-upstream.port.js';

import { PreviewSessionsService } from './preview-sessions.service.js';
import { PreviewTargetService } from './preview-target.service.js';
import { PreviewTunnelSession } from './preview-tunnel-session.js';


/** Serves the previews to the browsers that open a preview connection, one `PreviewTunnelSession` each. */
@Injectable()
export class PreviewTunnelService implements OnModuleInit, OnModuleDestroy {
  private unsubscribe?: () => void;

  constructor(
    @Inject(IPreviewTransportPort) private readonly transport: IPreviewTransportPort,
    @Inject(IPreviewBundlePort) private readonly bundles: IPreviewBundlePort,
    @Inject(IPreviewUpstreamPort) private readonly upstream: IPreviewUpstreamPort,
    private readonly targets: PreviewTargetService,
    private readonly sessions: PreviewSessionsService,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = this.transport.onConnection((connection) => {
      new PreviewTunnelSession(connection, { targets: this.targets, sessions: this.sessions, bundles: this.bundles, upstream: this.upstream });
    });
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }
}
