import type { PreviewTask } from '@agent-remote-control/protocol/preview';
import { failureOf, type Refused } from '@agent-remote-control/protocol/server-message';
import { Injectable } from '@nestjs/common';

import { PreviewRunsService } from '../services/preview-runs.service.js';
import { PreviewTargetService } from '../services/preview-target.service.js';


export type IssuePreviewTicketInput = {
  readonly project: string;
  readonly task?: PreviewTask;
  /** The web service whose page the ticket opens. */
  readonly service: string;
  readonly host: string;
};

export type IssuePreviewTicketOutcome =
  | { readonly ok: true; readonly port: number; readonly ticket: string }
  | Refused;

/** Issues a single-use ticket for the authenticated proxy of a running web service of a dev preview. */
@Injectable()
export class IssuePreviewTicketUseCase {
  constructor(
    private readonly targets: PreviewTargetService,
    private readonly runs: PreviewRunsService,
  ) {}

  async execute(input: IssuePreviewTicketInput): Promise<IssuePreviewTicketOutcome> {
    const resolved = await this.targets.resolve(input.project, input.task);
    if (!resolved.ok) {
      return resolved;
    }
    const issued = this.runs.issueProxyTicket(resolved.target.folder, input.service, input.host);
    if (!issued) {
      return { ok: false, ...failureOf('preview.notRunning') };
    }
    return { ok: true, port: issued.proxyPort, ticket: issued.ticket };
  }
}
