import type { PreviewMode, PreviewTask } from '@agent-remote-control/protocol/preview';
import { Injectable } from '@nestjs/common';

import type { PreviewOutcome } from '../models/preview-view.model.js';
import { PreviewRunsService } from '../services/preview-runs.service.js';
import { PreviewTargetService } from '../services/preview-target.service.js';

import { PREVIEW_RELEASING_ERROR, StartPreviewUseCase } from './start-preview.use-case.js';


/**
 * Opens the preview a panel shows: a project that has recorded its preview always has the opened service and the ones
 * it needs starting or running, so what stopped (after a restart of the server, or an idle stop) starts again, and
 * asking counts as someone still looking. A service that failed stays failed until a retry. A project without a
 * recorded preview answers its stopped state, not configured.
 */
@Injectable()
export class OpenPreviewUseCase {
  constructor(
    private readonly targets: PreviewTargetService,
    private readonly runs: PreviewRunsService,
    private readonly start: StartPreviewUseCase,
  ) {}

  async execute(input: { readonly project: string; readonly task?: PreviewTask; readonly mode?: PreviewMode; readonly service?: string }): Promise<PreviewOutcome> {
    const resolved = await this.targets.resolve(input.project, input.task);
    if (!resolved.ok) {
      return resolved;
    }
    const { target } = resolved;
    if (this.runs.isReleasing(target.folder)) {
      return { ok: false, ...PREVIEW_RELEASING_ERROR };
    }
    const mode = input.mode ?? 'dev';
    if (target.preview === null) {
      return { ok: true, view: { ...this.runs.state(target.folder, target.project, mode, target.task), configured: false, previews: [] } };
    }
    return this.start.execute({ project: target.project, task: target.task, mode, service: input.service, action: 'open' });
  }
}
