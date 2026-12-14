import { outputSourceKey, type PreviewMode, type PreviewOutputSource, type PreviewTask } from '@agent-remote-control/protocol/preview';
import { failureOf, type Refused } from '@agent-remote-control/protocol/server-message';
import { Injectable } from '@nestjs/common';

import type { ProjectPreview } from '../../projects/models/project-preview.model.js';
import type { PreviewOutputChange } from '../models/preview-output.model.js';
import { PreviewOutputService } from '../services/preview-output.service.js';
import { PreviewTargetService } from '../services/preview-target.service.js';


export type WatchPreviewOutputInput = {
  readonly project: string;
  readonly task?: PreviewTask;
  readonly mode: PreviewMode;
  readonly source: PreviewOutputSource;
};

/**
 * Reads the output of a setup step or of a phase of a service of a folder's preview, one the project's recorded preview
 * has in that mode: `listener` hears what it holds, then what it adds, until the returned `unwatch`. Reading counts as
 * nobody looking, since the panel that reads it asks for the preview on its own.
 */
@Injectable()
export class WatchPreviewOutputUseCase {
  constructor(
    private readonly targets: PreviewTargetService,
    private readonly outputs: PreviewOutputService,
  ) {}

  async execute(input: WatchPreviewOutputInput, listener: (change: PreviewOutputChange) => void): Promise<{ readonly ok: true; readonly unwatch: () => void } | Refused> {
    const resolved = await this.targets.resolve(input.project, input.task);
    if (!resolved.ok) {
      return resolved;
    }
    const { target } = resolved;
    if (target.preview === null || !hasSource(target.preview, input.mode, input.source)) {
      return { ok: false, ...failureOf('preview.unknownOutput', { source: outputSourceKey(input.source) }) };
    }
    return { ok: true, unwatch: this.outputs.watch(target.folder, input.mode, input.source, listener) };
  }
}

/** Whether the preview has the source in `mode`: a setup step, or a phase a service goes through in that mode. */
function hasSource(preview: ProjectPreview, mode: PreviewMode, source: PreviewOutputSource): boolean {
  if (source.kind === 'setup') {
    return preview.setup.some(step => step.name === source.step);
  }
  const service = preview.services.find(candidate => candidate.name === source.service);
  if (service === undefined) {
    return false;
  }
  if (mode === 'bundled') {
    return source.phase === 'build' && service.web;
  }
  return source.phase === 'start'
    || (source.phase === 'cleanup' && service.cleanupCommand !== null)
    || (source.phase === 'prepare' && service.prepareCommand !== null);
}
