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
  readonly setupCommand?: string | null;
  readonly command?: string;
  readonly buildCommand?: string;
  readonly outputDir?: string;
  readonly workingDir?: string;
  /** Builds a running bundled preview again. */
  readonly rebuild?: boolean;
};

/**
 * Starts the preview of a project folder or of a task folder. A project runs only the commands it has: a template's, or
 * the ones the user gives here, which are kept for the project. A package manager is never guessed.
 */
@Injectable()
export class StartPreviewUseCase {
  constructor(
    private readonly targets: PreviewTargetService,
    private readonly sessions: PreviewSessionsService,
  ) {}

  async execute(input: StartPreviewInput): Promise<PreviewOutcome> {
    const resolved = await this.targets.resolve(input.project, input.task);
    if (!resolved.ok) {
      return resolved;
    }
    const { target } = resolved;
    const mode = input.mode ?? 'dev';
    const workingDirInput = input.workingDir === '.' ? null : input.workingDir;
    const changes = {
      ...(input.setupCommand !== undefined && { setupCommand: input.setupCommand }),
      ...(input.command !== undefined && { devCommand: input.command }),
      ...(input.buildCommand !== undefined && { buildCommand: input.buildCommand }),
      ...(input.outputDir !== undefined && { outputDir: input.outputDir }),
      ...(workingDirInput !== undefined && { workingDir: workingDirInput }),
    };
    const hasChanges = Object.keys(changes).length > 0;
    if (hasChanges) {
      await this.targets.saveCommands(target.project, { ...changes, recordedBy: 'user' });
    }
    const setupCommand = input.setupCommand !== undefined ? input.setupCommand : target.setupCommand;
    const devCommand = input.command ?? target.devCommand;
    const buildCommand = input.buildCommand ?? target.buildCommand;
    const outputDir = input.outputDir ?? target.outputDir;
    const workingDir = workingDirInput !== undefined ? workingDirInput : target.workingDir;
    const recordedBy = hasChanges ? 'user' : target.recordedBy;
    const command = mode === 'dev' ? devCommand : buildCommand;
    if (command === null) {
      return {
        ok: false,
        error: mode === 'dev'
          ? 'This project has no dev command yet. Give the command that starts its dev server, with {port} where the port goes.'
          : 'This project has no build command yet. Give the command that builds it and the folder the build writes.',
      };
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
    return { ok: true, view: { ...state, setupCommand, devCommand, buildCommand, outputDir, workingDir, recordedBy } };
  }
}
