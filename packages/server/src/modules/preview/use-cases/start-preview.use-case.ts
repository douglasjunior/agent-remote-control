import type { PreviewMode, PreviewTask } from '@agent-remote-control/protocol/preview';
import { failureOf } from '@agent-remote-control/protocol/server-message';
import { Injectable, Logger } from '@nestjs/common';

import type { PreviewOutcome } from '../models/preview-view.model.js';
import { PreviewRunsService } from '../services/preview-runs.service.js';
import { PreviewTargetService } from '../services/preview-target.service.js';
import { previewChoices } from '../utils/preview-choices.util.js';


export type StartPreviewInput = {
  readonly project: string;
  readonly task?: PreviewTask;
  readonly mode?: PreviewMode;
  /** The web service to open; the project's first one when left out. */
  readonly service?: string;
  /** `open` starts what is missing; `retry` also starts again what failed; `rebuild` builds a bundled service again. */
  readonly action: 'open' | 'retry' | 'rebuild';
};

export const PREVIEW_CLOSING_ERROR = failureOf('preview.closing');

export const PREVIEW_RELEASING_ERROR = failureOf('preview.releasing');

export const PREVIEW_NOT_CONFIGURED_ERROR = failureOf('preview.notConfigured');

/**
 * Opens a preview of a project folder or of a task folder with the preview the project has recorded: a template's, or
 * one an agent recorded. A package manager is never guessed. The project folder's dev preview keeps the port each
 * service was given, so its pages keep their address across restarts; a task folder takes free ports. A web service
 * without a build has nothing to run in `bundled`: opening or retrying it there answers the state, whose `previews`
 * say so.
 */
@Injectable()
export class StartPreviewUseCase {
  private readonly logger = new Logger(StartPreviewUseCase.name);

  constructor(
    private readonly targets: PreviewTargetService,
    private readonly runs: PreviewRunsService,
  ) {}

  async execute(input: StartPreviewInput): Promise<PreviewOutcome> {
    if (this.runs.isClosing) {
      return { ok: false, ...PREVIEW_CLOSING_ERROR };
    }
    const resolved = await this.targets.resolve(input.project, input.task);
    if (!resolved.ok) {
      return resolved;
    }
    const { target } = resolved;
    if (this.runs.isReleasing(target.folder)) {
      return { ok: false, ...PREVIEW_RELEASING_ERROR };
    }
    const mode = input.mode ?? 'dev';
    const previews = previewChoices(target.preview);
    if (target.preview === null || previews.length === 0) {
      return { ok: false, ...PREVIEW_NOT_CONFIGURED_ERROR };
    }
    const service = input.service ?? previews[0].name;
    const offered = previews.find(candidate => candidate.name === service);
    if (offered === undefined) {
      return { ok: false, ...failureOf('preview.unknownService', { project: target.project, service }) };
    }
    if (mode === 'bundled' && !offered.bundled) {
      return input.action === 'rebuild'
        ? { ok: false, ...failureOf('preview.noBuildCommand', { service }) }
        : { ok: true, view: { ...this.runs.state(target.folder, target.project, mode, target.task), configured: true, previews } };
    }
    const keepsPorts = mode === 'dev' && target.task === undefined;
    const state = await this.runs.start({
      folder: target.folder,
      project: target.project,
      task: target.task,
      mode,
      preview: target.preview,
      service,
      action: input.action,
      ...(keepsPorts && {
        preferredPorts: await this.targets.ports(target.project),
        onPortAllocated: (name, port) => void this.targets.savePort(target.project, name, port).catch((error: unknown) => {
          this.logger.warn(`preview_port_save_failed: ${error instanceof Error ? error.message : String(error)}`);
        }),
      }),
    });
    return { ok: true, view: { ...state, configured: true, previews } };
  }
}
