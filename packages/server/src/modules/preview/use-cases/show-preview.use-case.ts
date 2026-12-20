import type { ActivePreviewRunState, PreviewOutputSource, PreviewTask } from '@agent-remote-control/protocol/preview';
import { Inject, Injectable } from '@nestjs/common';

import { startOrder } from '../../projects/utils/project-preview.util.js';
import { SHOW_PREVIEW_TIMEOUT_MS } from '../constants/preview-limits.constant.js';
import type { PreviewState } from '../models/preview-state.model.js';
import { IPreviewChoicePort } from '../ports/preview-choice.port.js';
import { IPreviewFocusNotifierPort } from '../ports/preview-focus-notifier.port.js';
import { PreviewOutputService } from '../services/preview-output.service.js';
import { PreviewRunsService } from '../services/preview-runs.service.js';
import { PreviewTargetService } from '../services/preview-target.service.js';
import { previewChoices } from '../utils/preview-choices.util.js';

import { StartPreviewUseCase } from './start-preview.use-case.js';


export type ShowPreviewInput = {
  readonly conversationId: string;
  readonly project?: string;
  readonly taskId?: string;
  /** The web service to show, which becomes the conversation's choice; left out, the one chosen last, else the project's first. */
  readonly service?: string;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
};

export type ShowPreviewOutcome =
  | { readonly ok: true; readonly targetLabel: string; readonly project: string; readonly task?: PreviewTask; readonly service: string; readonly starting?: { readonly progress: string } }
  | { readonly ok: false; readonly error: string; readonly logs?: readonly string[] };

type Settlement =
  | { readonly kind: 'starting'; readonly progress: string }
  | { readonly kind: 'running' }
  | { readonly kind: 'failed'; readonly error: string; readonly source: PreviewOutputSource }
  | { readonly kind: 'stopped' };

/**
 * Starts the dev preview of a web service of a project or task folder, with the services it needs (again for what
 * failed), waits until it is running or something on its way failed (up to `SHOW_PREVIEW_TIMEOUT_MS`), and tells open web pages of the
 * conversation to open the preview panel on it. Which web service it shows is the conversation's choice for the
 * project (`IPreviewChoicePort`) when the project still offers it, and naming one makes it the choice.
 */
@Injectable()
export class ShowPreviewUseCase {
  constructor(
    private readonly targets: PreviewTargetService,
    private readonly runs: PreviewRunsService,
    private readonly startPreview: StartPreviewUseCase,
    @Inject(IPreviewFocusNotifierPort) private readonly focusNotifier: IPreviewFocusNotifierPort,
    @Inject(IPreviewChoicePort) private readonly choices: IPreviewChoicePort,
    private readonly outputs: PreviewOutputService,
  ) {}

  async execute(input: ShowPreviewInput): Promise<ShowPreviewOutcome> {
    const resolved = input.taskId !== undefined
      ? await this.targets.resolveTask(input.conversationId, input.taskId)
      : await this.targets.resolve(input.project ?? '');
    if (!resolved.ok) {
      return resolved;
    }
    const { target } = resolved;
    const previews = previewChoices(target.preview, 'dev');
    if (target.preview === null || previews.length === 0) {
      return { ok: false, error: `Project "${target.project}" has no preview recorded: its setup steps and services are recorded with \`project_set_preview\` before it can be shown.` };
    }
    const service = input.service ?? await this.chosenService(input.conversationId, target.project, previews);
    if (!previews.includes(service)) {
      return { ok: false, error: `Project "${target.project}" has no web service "${service}". Its previews are: ${previews.join(', ')}.` };
    }
    if (input.service !== undefined) {
      await this.choices.save(input.conversationId, target.project, service);
    }
    // An agent shows a preview after fixing what failed in it, so what failed starts again.
    const outcome = await this.startPreview.execute({ project: target.project, task: target.task, mode: 'dev', service, action: 'retry' });
    if (!outcome.ok) {
      return outcome;
    }
    const needed = startOrder(target.preview, service).map(definition => definition.name);
    const settled = await this.waitForSettlement(target.folder, target.project, target.task, service, needed, input.timeoutMs ?? SHOW_PREVIEW_TIMEOUT_MS, input.signal);
    const shown = { project: target.project, ...(target.task !== undefined && { task: target.task }), service };
    const answer = { ok: true as const, targetLabel: target.task ? `${target.project} (${target.task.taskId})` : target.project, ...shown };
    switch (settled.kind) {
      case 'starting':
        if (!input.signal?.aborted) {
          this.focusNotifier.notify({ conversationId: input.conversationId, ...shown });
        }
        return { ...answer, starting: { progress: settled.progress } };
      case 'running':
        this.focusNotifier.notify({ conversationId: input.conversationId, ...shown });
        return answer;
      case 'failed':
        return { ok: false, error: settled.error, logs: this.outputs.snapshot(target.folder, 'dev', settled.source).lines };
      case 'stopped':
        return { ok: false, error: 'The preview stopped before it was ready.' };
    }
  }

  private async chosenService(conversationId: string, project: string, previews: readonly string[]): Promise<string> {
    const chosen = await this.choices.get(conversationId, project);
    return chosen !== null && previews.includes(chosen) ? chosen : previews[0];
  }

  private waitForSettlement(
    folder: string,
    project: string,
    task: PreviewTask | undefined,
    service: string,
    needed: readonly string[],
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<Settlement> {
    const current = settlementOf(this.runs.state(folder, project, 'dev', task), service, needed);
    if (current.kind !== 'starting' || signal?.aborted) {
      return Promise.resolve(current);
    }
    return new Promise((resolve) => {
      const onAbort = () => finish(settlementOf(this.runs.state(folder, project, 'dev', task), service, needed));
      const unsubscribe = this.runs.onChange((state) => {
        if (state.folder === folder && state.mode === 'dev') {
          const settlement = settlementOf(state, service, needed);
          if (settlement.kind !== 'starting') {
            finish(settlement);
          }
        }
      });
      signal?.addEventListener('abort', onAbort, { once: true });
      const timer = setTimeout(() => finish(settlementOf(this.runs.state(folder, project, 'dev', task), service, needed)), timeoutMs);
      timer.unref();
      function finish(settlement: Settlement) {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        unsubscribe();
        resolve(settlement);
      }
    });
  }
}

/**
 * Where the preview of `service` is: failed at a setup step, starting while a setup step is not done (a setup run again
 * leaves the services running and starts again the ones that fail meanwhile), failed at the first of the `needed`
 * services that failed (a dependency's failure says the most), with the output that failed, running once `service`
 * runs, else starting, with what it is doing now.
 */
function settlementOf({ run }: PreviewState, service: string, needed: readonly string[]): Settlement {
  if (run.status === 'stopped') {
    return { kind: 'stopped' };
  }
  const step = run.setup.find(candidate => candidate.status === 'failed');
  if (step?.status === 'failed') {
    return { kind: 'failed', error: `Setup step "${step.name}": ${step.error}`, source: { kind: 'setup', step: step.name } };
  }
  if (run.setup.some(candidate => candidate.status !== 'done')) {
    return { kind: 'starting', progress: progressOf(run, service, needed) };
  }
  for (const name of needed) {
    const state = run.services.find(candidate => candidate.name === name);
    if (state?.status === 'failed') {
      return { kind: 'failed', error: `Service "${name}": ${state.error}`, source: { kind: 'service', service: name, phase: state.phase } };
    }
  }
  if (run.services.find(candidate => candidate.name === service)?.status === 'running') {
    return { kind: 'running' };
  }
  return { kind: 'starting', progress: progressOf(run, service, needed) };
}

/** The setup step that is not done, else the first dependency of `service` that does not run yet, else `service`. */
function progressOf(run: ActivePreviewRunState, service: string, needed: readonly string[]): string {
  const step = run.setup.find(candidate => candidate.status !== 'done');
  if (step !== undefined) {
    return `setup step "${step.name}" is ${step.status}`;
  }
  const stateOf = (name: string) => run.services.find(candidate => candidate.name === name);
  const name = needed.find(candidate => candidate !== service && stateOf(candidate)?.status !== 'running') ?? service;
  const state = stateOf(name);
  return state?.status === 'starting' ? `service "${name}" is in its ${state.phase} phase` : `service "${name}" is waiting`;
}
