import type { PreviewTask } from '@agent-remote-control/protocol/preview';
import { failureOf, type Refused } from '@agent-remote-control/protocol/server-message';
import { Injectable } from '@nestjs/common';

import { PreviewSessionsService } from '../services/preview-sessions.service.js';
import { PreviewTargetService } from '../services/preview-target.service.js';
import { isLoopbackHost } from '../utils/loopback-host.util.js';


export type IssuePreviewTicketInput = {
  readonly project: string;
  readonly task?: PreviewTask;
  readonly host: string;
  readonly crossSite: boolean;
};

export type IssuePreviewTicketOutcome =
  | { readonly ok: true; readonly port: number; readonly ticket: string }
  | Refused;

/** Issues a single-use ticket for the authenticated proxy of a running dev preview. */
@Injectable()
export class IssuePreviewTicketUseCase {
  constructor(
    private readonly targets: PreviewTargetService,
    private readonly sessions: PreviewSessionsService,
  ) {}

  async execute(input: IssuePreviewTicketInput): Promise<IssuePreviewTicketOutcome> {
    if (input.crossSite && !isLoopbackHost(input.host)) {
      return { ok: false, ...failureOf('preview.crossSiteUnreachable') };
    }
    const resolved = await this.targets.resolve(input.project, input.task);
    if (!resolved.ok) {
      return resolved;
    }
    const issued = this.sessions.issueProxyTicket(resolved.target.folder, input.host, input.crossSite);
    if (!issued) {
      return { ok: false, ...failureOf('preview.notRunning') };
    }
    return { ok: true, port: issued.proxyPort, ticket: issued.ticket };
  }
}
