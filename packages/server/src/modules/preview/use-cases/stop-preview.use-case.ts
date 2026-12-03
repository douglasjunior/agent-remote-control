import type { PreviewMode, PreviewTask } from '@agent-remote-control/protocol/preview';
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

  async execute(input: { readonly project: string; readonly task?: PreviewTask; readonly mode?: PreviewMode }): Promise<PreviewOutcome> {
    const resolved = await this.targets.resolve(input.project, input.task);
    if (!resolved.ok) {
      return resolved;
    }
    const { target } = resolved;
    const state = await this.sessions.stop(target.folder, target.project, input.mode ?? 'dev', target.task);
    return {
      ok: true,
      view: {
        ...state,
        setupCommand: target.setupCommand,
        devCommand: target.devCommand,
        buildCommand: target.buildCommand,
        outputDir: target.outputDir,
        workingDir: target.workingDir,
        recordedBy: target.recordedBy,
      },
    };
  }
}
