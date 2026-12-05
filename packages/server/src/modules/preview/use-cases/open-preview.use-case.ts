import type { PreviewMode, PreviewTask } from '@agent-remote-control/protocol/preview';
import { Injectable } from '@nestjs/common';

import type { PreviewOutcome } from '../models/preview-view.model.js';
import { PreviewSessionsService } from '../services/preview-sessions.service.js';
import { PreviewTargetService } from '../services/preview-target.service.js';
import { isPreviewConfigured } from '../utils/preview-configured.util.js';

import { PREVIEW_RELEASING_ERROR, StartPreviewUseCase } from './start-preview.use-case.js';


/**
 * Opens the preview a panel shows: a project with the command of the mode recorded always has its preview starting or
 * running, so a stopped one (after a restart of the server, or an idle stop) is started again. A preview that failed
 * stays failed until a retry, and asking counts as someone still looking, which keeps it from stopping as idle.
 */
@Injectable()
export class OpenPreviewUseCase {
  constructor(
    private readonly targets: PreviewTargetService,
    private readonly sessions: PreviewSessionsService,
    private readonly start: StartPreviewUseCase,
  ) {}

  async execute(input: { readonly project: string; readonly task?: PreviewTask; readonly mode?: PreviewMode }): Promise<PreviewOutcome> {
    const resolved = await this.targets.resolve(input.project, input.task);
    if (!resolved.ok) {
      return resolved;
    }
    const { target } = resolved;
    if (this.sessions.isReleasing(target.folder)) {
      return { ok: false, error: PREVIEW_RELEASING_ERROR };
    }
    const mode = input.mode ?? 'dev';
    const configured = isPreviewConfigured(target, mode);
    const state = this.sessions.state(target.folder, target.project, mode, target.task);
    if (configured && state.status === 'stopped') {
      return this.start.execute({ project: target.project, task: target.task, mode });
    }
    this.sessions.touch(target.folder, mode);
    return { ok: true, view: { ...state, configured } };
  }
}
