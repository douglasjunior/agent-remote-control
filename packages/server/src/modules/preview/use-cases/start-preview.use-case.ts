import type { PreviewMode, PreviewTask } from '@agent-remote-control/protocol/preview';
import { Injectable } from '@nestjs/common';
import { join } from 'node:path';

import type { PreviewOutcome } from '../models/preview-view.model.js';
import { PreviewSessionsService } from '../services/preview-sessions.service.js';
import { PreviewTargetService } from '../services/preview-target.service.js';


export const DEFAULT_OUTPUT_DIR = 'dist';

export type StartPreviewInput = {
  readonly project: string;
  readonly task?: PreviewTask;
  readonly mode?: PreviewMode;
  /** Builds a running bundled preview again. */
  readonly rebuild?: boolean;
};

export const PREVIEW_CLOSING_ERROR = 'The server is shutting down.';

export const PREVIEW_RELEASING_ERROR = 'This task folder is being released.';

export const PREVIEW_NOT_CONFIGURED_ERROR = 'This app isn\'t ready to preview yet. Ask in the chat to set up the preview.';

/**
 * Starts the preview of a project folder or of a task folder with the commands the project has recorded: a template's,
 * or the ones an agent recorded. A package manager is never guessed. A preview that fails is started again by calling
 * it again.
 */
@Injectable()
export class StartPreviewUseCase {
  constructor(
    private readonly targets: PreviewTargetService,
    private readonly sessions: PreviewSessionsService,
  ) {}

  async execute(input: StartPreviewInput): Promise<PreviewOutcome> {
    if (this.sessions.isClosing) {
      return { ok: false, error: PREVIEW_CLOSING_ERROR };
    }
    const resolved = await this.targets.resolve(input.project, input.task);
    if (!resolved.ok) {
      return resolved;
    }
    const { target } = resolved;
    if (this.sessions.isReleasing(target.folder)) {
      return { ok: false, error: PREVIEW_RELEASING_ERROR };
    }
    const mode = input.mode ?? 'dev';
    const { setupCommand, buildCommand, outputDir, workingDir } = target;
    const command = mode === 'dev' ? target.devCommand : buildCommand;
    if (command === null) {
      return { ok: false, error: PREVIEW_NOT_CONFIGURED_ERROR };
    }
    const runFolder = workingDir ? join(target.folder, workingDir) : target.folder;
    const isProjectDev = mode === 'dev' && target.task === undefined;
    const state = await this.sessions.start({
      folder: target.folder,
      runFolder,
      project: target.project,
      task: target.task,
      setupCommand,
      command,
      mode,
      ...(isProjectDev && {
        preferredPort: target.previewPort,
        ...(target.previewPort === null && { onPortAllocated: port => this.targets.savePreviewPort(target.project, port) }),
      }),
      outputDir: outputDir ?? DEFAULT_OUTPUT_DIR,
      rebuild: input.rebuild,
    });
    return { ok: true, view: { ...state, configured: true } };
  }
}
