import { Injectable } from '@nestjs/common';

import type { PreviewOutcome } from '../models/preview-view.model.js';
import { PreviewSessionsService } from '../services/preview-sessions.service.js';
import { PreviewTargetService } from '../services/preview-target.service.js';


/** The state of a project's preview; asking counts as someone still looking, which keeps it from stopping as idle. */
@Injectable()
export class GetPreviewUseCase {
  constructor(
    private readonly targets: PreviewTargetService,
    private readonly sessions: PreviewSessionsService,
  ) {}

  async execute(input: { readonly project: string; readonly folder?: string }): Promise<PreviewOutcome> {
    const target = await this.targets.resolve(input.project, input.folder);
    if (target === null) {
      return { ok: false, error: `Unknown project "${input.project}"` };
    }
    this.sessions.touch(target.folder);
    return { ok: true, view: { ...this.sessions.state(target.folder, target.project), devCommand: target.devCommand } };
  }
}
