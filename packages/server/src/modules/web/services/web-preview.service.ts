import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { type Failure, reasonFrom } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import type { PreviewState } from '../../preview/models/preview-state.model.js';
import type { PreviewOutcome, PreviewView } from '../../preview/models/preview-view.model.js';
import { IPreviewChoicePort } from '../../preview/ports/preview-choice.port.js';
import { IPreviewFocusNotifierPort, type PreviewFocusEvent } from '../../preview/ports/preview-focus-notifier.port.js';
import { IPreviewReloadNotifierPort, type PreviewReloadEvent } from '../../preview/ports/preview-reload-notifier.port.js';
import { PreviewRunsService } from '../../preview/services/preview-runs.service.js';
import { ChoosePreviewUseCase } from '../../preview/use-cases/choose-preview.use-case.js';
import { IssuePreviewTicketUseCase } from '../../preview/use-cases/issue-preview-ticket.use-case.js';
import { ListPreviewChoicesUseCase } from '../../preview/use-cases/list-preview-choices.use-case.js';
import { ListPreviewTasksUseCase } from '../../preview/use-cases/list-preview-tasks.use-case.js';
import { OpenPreviewUseCase } from '../../preview/use-cases/open-preview.use-case.js';
import { StartPreviewUseCase } from '../../preview/use-cases/start-preview.use-case.js';
import { previewChoices } from '../../preview/utils/preview-choices.util.js';
import { IProjectPreviewPort } from '../../projects/ports/project-preview.port.js';
import { ITaskFoldersChangeNotifierPort } from '../../workspace/ports/task-folders-change-notifier.port.js';
import type { IClientConnection } from '../ports/client-transport.port.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';


type PreviewCommand = Extract<ClientCommand, { type: 'preview.open' | 'preview.retry' | 'preview.rebuild' | 'preview.targets' | 'preview.ticket' | 'preview.choose' | 'preview.choices' }>;
type TargetCommand = Exclude<PreviewCommand, { type: 'preview.targets' | 'preview.ticket' | 'preview.choose' | 'preview.choices' }>;

/**
 * The previews of the projects and their task folders for the web channel: the requester gets the answer to its
 * command, and every connection hears each change of state, whoever caused it (a stop for being idle included), and each
 * change of the previews a conversation chose, whether the person or an agent made it.
 */
@Injectable()
export class WebPreviewService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WebPreviewService.name);
  private unsubscribe?: () => void;
  private unsubscribeFocus?: () => void;
  private unsubscribeReload?: () => void;
  private unsubscribeChanges?: () => void;
  private unsubscribeFolders?: () => void;
  private unsubscribeChoices?: () => void;

  constructor(
    private readonly openPreview: OpenPreviewUseCase,
    private readonly startPreview: StartPreviewUseCase,
    private readonly listTasks: ListPreviewTasksUseCase,
    private readonly issueTicket: IssuePreviewTicketUseCase,
    private readonly chooseUseCase: ChoosePreviewUseCase,
    private readonly listChoices: ListPreviewChoicesUseCase,
    private readonly runs: PreviewRunsService,
    @Inject(IProjectPreviewPort) private readonly previews: IProjectPreviewPort,
    private readonly registry: WebConnectionRegistryService,
    @Inject(IPreviewFocusNotifierPort) private readonly focusNotifier: IPreviewFocusNotifierPort,
    @Inject(IPreviewReloadNotifierPort) private readonly reloadNotifier: IPreviewReloadNotifierPort,
    @Inject(IPreviewChoicePort) private readonly choices: IPreviewChoicePort,
    @Inject(ITaskFoldersChangeNotifierPort) private readonly folderChanges: ITaskFoldersChangeNotifierPort,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = this.runs.onChange(state => void this.broadcast(state));
    this.unsubscribeFocus = this.focusNotifier.onFocus(event => this.broadcastFocus(event));
    this.unsubscribeReload = this.reloadNotifier.onReload(event => this.broadcastReload(event));
    this.unsubscribeFolders = this.folderChanges.onChange(({ conversationId }) => this.broadcastTargets(conversationId));
    this.unsubscribeChoices = this.choices.onChange(conversationId => void this.broadcastChoices(conversationId));
    this.unsubscribeChanges = this.previews.onChange(project => void this.broadcastChange(project));
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
    this.unsubscribeFocus?.();
    this.unsubscribeReload?.();
    this.unsubscribeChanges?.();
    this.unsubscribeFolders?.();
    this.unsubscribeChoices?.();
  }

  async handle(connection: IClientConnection, command: PreviewCommand): Promise<void> {
    if (command.type === 'preview.targets') {
      connection.send({ type: 'preview.targets', conversationId: command.conversationId, taskIds: [...await this.listTasks.execute(command.conversationId)] });
      return;
    }
    if (command.type === 'preview.choices') {
      connection.send({ type: 'preview.choices', conversationId: command.conversationId, choices: { ...await this.listChoices.execute(command.conversationId) } });
      return;
    }
    if (command.type === 'preview.choose') {
      const outcome = await this.chooseUseCase.execute(command);
      if (!outcome.ok) {
        connection.send({ type: 'preview.refused', project: command.project, service: command.service, ...reasonFrom(outcome) });
      }
      return;
    }
    if (command.type === 'preview.ticket') {
      const outcome = await this.issueTicket.execute(command);
      const target = { project: command.project, ...(command.task !== undefined && { task: command.task }) };
      connection.send(outcome.ok
        ? { type: 'preview.ticket', requestId: command.requestId, ...target, service: command.service, port: outcome.port, ticket: outcome.ticket }
        : { type: 'preview.refused', requestId: command.requestId, ...target, mode: 'dev', service: command.service, ...reasonFrom(outcome) });
      return;
    }
    const outcome = await this.outcome(command);
    connection.send(outcome.ok ? toEvent(outcome.view) : refusal(command, outcome));
  }

  private outcome(command: TargetCommand): Promise<PreviewOutcome> {
    switch (command.type) {
      case 'preview.open':
        return this.openPreview.execute(command);
      case 'preview.retry':
        return this.startPreview.execute({ ...command, action: 'retry' });
      case 'preview.rebuild':
        return this.startPreview.execute({ project: command.project, task: command.task, mode: 'bundled', service: command.service, action: 'rebuild' });
    }
  }

  private async broadcastTargets(conversationId: string): Promise<void> {
    this.registry.broadcast({ type: 'preview.targets', conversationId, taskIds: [...await this.listTasks.execute(conversationId)] });
  }

  private async broadcastChoices(conversationId: string): Promise<void> {
    try {
      this.registry.broadcast({ type: 'preview.choices', conversationId, choices: { ...await this.listChoices.execute(conversationId) } });
    } catch (error) {
      this.logger.error(`preview_choices_broadcast_failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private broadcastFocus(event: PreviewFocusEvent): void {
    this.registry.broadcast({
      type: 'preview.focus',
      conversationId: event.conversationId,
      target: { project: event.project, ...(event.task !== undefined && { task: event.task }) },
      service: event.service,
    });
  }

  private broadcastReload(event: PreviewReloadEvent): void {
    this.registry.broadcast({
      type: 'preview.reload',
      project: event.project,
      ...(event.task !== undefined && { task: event.task }),
    });
  }

  private async broadcastChange(project: string): Promise<void> {
    try {
      this.registry.broadcast({ type: 'preview.changed', project, previews: [...previewChoices(await this.previews.get(project))] });
    } catch (error) {
      this.logger.error(`preview_change_broadcast_failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async broadcast(state: PreviewState): Promise<void> {
    try {
      const previews = previewChoices(await this.previews.get(state.project));
      this.registry.broadcast(toEvent({ ...state, configured: previews.length > 0, previews }));
    } catch (error) {
      this.logger.error(`preview_broadcast_failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

function refusal(command: TargetCommand, failure: Failure): ServerEvent {
  const mode = command.type === 'preview.rebuild' ? 'bundled' : command.mode;
  return {
    type: 'preview.refused',
    project: command.project,
    ...(command.task !== undefined && { task: command.task }),
    ...(mode !== undefined && { mode }),
    ...(command.service !== undefined && { service: command.service }),
    ...reasonFrom(failure),
  };
}

function toEvent(view: PreviewView): ServerEvent {
  return {
    type: 'preview.state',
    project: view.project,
    ...(view.task !== undefined && { task: view.task }),
    mode: view.mode,
    configured: view.configured,
    previews: [...view.previews],
    state: view.run,
  };
}
