import { Injectable } from '@nestjs/common';

import type { PreviewOutcome } from '../models/preview-view.model.js';
import { PreviewSessionsService } from '../services/preview-sessions.service.js';
import { PreviewTargetService } from '../services/preview-target.service.js';


@Injectable()
export class StopPreviewUseCase {
  constructor(
    private readonly targets: PreviewTargetService,
    private readonly sessions: PreviewSessionsService,
  ) {}

  async execute(input: { readonly project: string; readonly folder?: string }): Promise<PreviewOutcome> {
    const target = await this.targets.resolve(input.project, input.folder);
    if (target === null) {
      return { ok: false, error: `Unknown project "${input.project}"` };
    }
    const state = await this.sessions.stop(target.folder, target.project);
    return { ok: true, view: { ...state, devCommand: target.devCommand } };
  }
}
