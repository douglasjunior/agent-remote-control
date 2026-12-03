import { Injectable } from '@nestjs/common';

import type { PreviewOutcome } from '../models/preview-view.model.js';
import { PreviewSessionsService } from '../services/preview-sessions.service.js';
import { PreviewTargetService } from '../services/preview-target.service.js';


/**
 * Starts the dev server of a project. A project runs only the dev command it has: a template's, or one the user gives
 * here, which is kept for the project. A package manager is never guessed.
 */
@Injectable()
export class StartPreviewUseCase {
  constructor(
    private readonly targets: PreviewTargetService,
    private readonly sessions: PreviewSessionsService,
  ) {}

  async execute(input: { readonly project: string; readonly folder?: string; readonly command?: string }): Promise<PreviewOutcome> {
    const target = await this.targets.resolve(input.project, input.folder);
    if (target === null) {
      return { ok: false, error: `Unknown project "${input.project}"` };
    }
    if (input.command !== undefined) {
      await this.targets.saveDevCommand(target.project, input.command);
    }
    const devCommand = input.command ?? target.devCommand;
    if (devCommand === null) {
      return { ok: false, error: 'This project has no dev command yet. Give the command that starts its dev server, with {port} where the port goes.' };
    }
    const state = await this.sessions.start(target.folder, target.project, devCommand);
    return { ok: true, view: { ...state, devCommand } };
  }
}
