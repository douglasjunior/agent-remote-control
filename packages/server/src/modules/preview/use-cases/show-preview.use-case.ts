import type { PreviewTask } from '@agent-remote-control/protocol/preview';
import { Inject, Injectable } from '@nestjs/common';

import type { PreviewState } from '../models/preview-state.model.js';
import { IPreviewFocusNotifierPort } from '../ports/preview-focus-notifier.port.js';
import { PreviewSessionsService } from '../services/preview-sessions.service.js';
import { PreviewTargetService } from '../services/preview-target.service.js';

import { StartPreviewUseCase } from './start-preview.use-case.js';


export const SHOW_PREVIEW_TIMEOUT_MS = 90_000;

export type ShowPreviewInput = {
  readonly conversationId: string;
  readonly project?: string;
  readonly taskId?: string;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
};

export type ShowPreviewOutcome =
  | { readonly ok: true; readonly targetLabel: string; readonly project: string; readonly task?: PreviewTask; readonly starting?: boolean }
  | { readonly ok: false; readonly error: string; readonly logs?: readonly string[] };

/**
 * Starts the dev preview of a project or task folder, waits until it is running or fails (up to `SHOW_PREVIEW_TIMEOUT_MS`),
 * and notifies open web clients of the conversation to open the preview panel on that target.
 */
@Injectable()
export class ShowPreviewUseCase {
  constructor(
    private readonly targets: PreviewTargetService,
    private readonly sessions: PreviewSessionsService,
    private readonly startPreview: StartPreviewUseCase,
    @Inject(IPreviewFocusNotifierPort) private readonly focusNotifier: IPreviewFocusNotifierPort,
  ) {}

  async execute(input: ShowPreviewInput): Promise<ShowPreviewOutcome> {
    const resolved = input.taskId !== undefined
      ? await this.targets.resolveTask(input.conversationId, input.taskId)
      : await this.targets.resolve(input.project ?? '');
    if (!resolved.ok) {
      return resolved;
    }
    const { target } = resolved;
    if (target.devCommand === null) {
      return { ok: false, error: `Project "${target.project}" has no dev command recorded. Read its manifest, lockfile and README, record the commands with \`project_set_commands\` (the dev command listens on 127.0.0.1 and takes \`{port}\`), then call \`preview_show\` again.` };
    }
    const outcome = await this.startPreview.execute({ project: target.project, task: target.task, mode: 'dev' });
    if (!outcome.ok) {
      return outcome;
    }
    const finalState = await this.waitForSettlement(
      target.folder,
      target.project,
      target.task,
      input.timeoutMs ?? SHOW_PREVIEW_TIMEOUT_MS,
      input.signal,
    );
    const targetLabel = target.task ? `${target.project} (${target.task.taskId})` : target.project;
    if (finalState.status === 'starting') {
      if (!input.signal?.aborted) {
        this.focusNotifier.notify({
          conversationId: input.conversationId,
          project: target.project,
          ...(target.task !== undefined && { task: target.task }),
        });
      }
      return {
        ok: true,
        targetLabel,
        project: target.project,
        ...(target.task !== undefined && { task: target.task }),
        starting: true,
      };
    }
    if (finalState.status !== 'running') {
      return finalState.status === 'failed'
        ? { ok: false, error: finalState.error, logs: finalState.logs }
        : { ok: false, error: 'The preview stopped before it was ready.' };
    }
    this.focusNotifier.notify({
      conversationId: input.conversationId,
      project: target.project,
      ...(target.task !== undefined && { task: target.task }),
    });
    return {
      ok: true,
      targetLabel,
      project: target.project,
      ...(target.task !== undefined && { task: target.task }),
    };
  }

  private waitForSettlement(
    folder: string,
    project: string,
    task: PreviewTask | undefined,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<PreviewState> {
    const current = this.sessions.state(folder, project, 'dev', task);
    if (current.status !== 'starting' || signal?.aborted) {
      return Promise.resolve(current);
    }
    return new Promise((resolve) => {
      const onAbort = () => finish(this.sessions.state(folder, project, 'dev', task));
      const unsubscribe = this.sessions.onChange((state) => {
        if (state.folder === folder && state.mode === 'dev' && state.status !== 'starting') {
          finish(state);
        }
      });
      signal?.addEventListener('abort', onAbort, { once: true });
      const timer = setTimeout(() => finish(this.sessions.state(folder, project, 'dev', task)), timeoutMs);
      timer.unref();
      function finish(state: PreviewState) {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        unsubscribe();
        resolve(state);
      }
    });
  }
}
