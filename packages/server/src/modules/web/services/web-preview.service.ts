import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { type Failure, reasonFrom } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import type { PreviewState } from '../../preview/models/preview-state.model.js';
import type { PreviewOutcome, PreviewView } from '../../preview/models/preview-view.model.js';
import { IPreviewFocusNotifierPort, type PreviewFocusEvent } from '../../preview/ports/preview-focus-notifier.port.js';
import { IPreviewReloadNotifierPort, type PreviewReloadEvent } from '../../preview/ports/preview-reload-notifier.port.js';
import { PreviewSessionsService } from '../../preview/services/preview-sessions.service.js';
import { IssuePreviewTicketUseCase } from '../../preview/use-cases/issue-preview-ticket.use-case.js';
import { ListPreviewTasksUseCase } from '../../preview/use-cases/list-preview-tasks.use-case.js';
import { OpenPreviewUseCase } from '../../preview/use-cases/open-preview.use-case.js';
import { StartPreviewUseCase } from '../../preview/use-cases/start-preview.use-case.js';
import { isPreviewConfigured } from '../../preview/utils/preview-configured.util.js';
import { IProjectSettingsPort } from '../../projects/ports/project-settings.port.js';
import { ITaskFoldersChangeNotifierPort } from '../../workspace/ports/task-folders-change-notifier.port.js';
import type { IClientConnection } from '../ports/client-transport.port.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';


type PreviewCommand = Extract<ClientCommand, { type: 'preview.open' | 'preview.retry' | 'preview.rebuild' | 'preview.targets' | 'preview.ticket' }>;
type TargetCommand = Exclude<PreviewCommand, { type: 'preview.targets' | 'preview.ticket' }>;

/**
 * The previews of the projects and their task folders for the web channel: the requester gets the answer to its
 * command, and every connection hears each change of state, whoever caused it (a stop for being idle included).
 */
@Injectable()
export class WebPreviewService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WebPreviewService.name);
  private unsubscribe?: () => void;
  private unsubscribeFocus?: () => void;
  private unsubscribeReload?: () => void;
  private unsubscribeCommands?: () => void;
  private unsubscribeFolders?: () => void;

  constructor(
    private readonly openPreview: OpenPreviewUseCase,
    private readonly startPreview: StartPreviewUseCase,
    private readonly listTasks: ListPreviewTasksUseCase,
    private readonly issueTicket: IssuePreviewTicketUseCase,
    private readonly sessions: PreviewSessionsService,
    @Inject(IProjectSettingsPort) private readonly projectSettings: IProjectSettingsPort,
    private readonly registry: WebConnectionRegistryService,
    @Inject(IPreviewFocusNotifierPort) private readonly focusNotifier: IPreviewFocusNotifierPort,
    @Inject(IPreviewReloadNotifierPort) private readonly reloadNotifier: IPreviewReloadNotifierPort,
    @Inject(ITaskFoldersChangeNotifierPort) private readonly folderChanges: ITaskFoldersChangeNotifierPort,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = this.sessions.onChange(state => void this.broadcast(state));
    this.unsubscribeFocus = this.focusNotifier.onFocus(event => this.broadcastFocus(event));
    this.unsubscribeReload = this.reloadNotifier.onReload(event => this.broadcastReload(event));
    this.unsubscribeFolders = this.folderChanges.onChange(({ conversationId }) => this.broadcastTargets(conversationId));
    this.unsubscribeCommands = this.projectSettings.onCommandsChange(project => this.registry.broadcast({ type: 'preview.commands', project }));
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
    this.unsubscribeFocus?.();
    this.unsubscribeReload?.();
    this.unsubscribeCommands?.();
    this.unsubscribeFolders?.();
  }

  async handle(connection: IClientConnection, command: PreviewCommand): Promise<void> {
    if (command.type === 'preview.targets') {
      connection.send({ type: 'preview.targets', conversationId: command.conversationId, taskIds: [...await this.listTasks.execute(command.conversationId)] });
      return;
    }
    if (command.type === 'preview.ticket') {
      const outcome = await this.issueTicket.execute(command);
      connection.send(outcome.ok
        ? { type: 'preview.ticket', requestId: command.requestId, project: command.project, ...(command.task !== undefined && { task: command.task }), port: outcome.port, ticket: outcome.ticket }
        : { type: 'preview.refused', requestId: command.requestId, project: command.project, ...(command.task !== undefined && { task: command.task }), mode: 'dev', ...reasonFrom(outcome) });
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
        return this.startPreview.execute(command);
      case 'preview.rebuild':
        return this.startPreview.execute({ project: command.project, task: command.task, mode: 'bundled', rebuild: true });
    }
  }

  private async broadcastTargets(conversationId: string): Promise<void> {
    this.registry.broadcast({ type: 'preview.targets', conversationId, taskIds: [...await this.listTasks.execute(conversationId)] });
  }

  private broadcastFocus(event: PreviewFocusEvent): void {
    this.registry.broadcast({
      type: 'preview.focus',
      conversationId: event.conversationId,
      target: {
        project: event.project,
        ...(event.task !== undefined && { task: event.task }),
      },
    });
  }

  private broadcastReload(event: PreviewReloadEvent): void {
    this.registry.broadcast({
      type: 'preview.reload',
      project: event.project,
      ...(event.task !== undefined && { task: event.task }),
    });
  }

  private async broadcast(state: PreviewState): Promise<void> {
    try {
      const settings = await this.projectSettings.get(state.project);
      this.registry.broadcast(toEvent({ ...state, configured: isPreviewConfigured(settings, state.mode) }));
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
    ...reasonFrom(failure),
  };
}

function toEvent(view: PreviewView): ServerEvent {
  const base = {
    type: 'preview.state' as const,
    project: view.project,
    ...(view.task !== undefined && { task: view.task }),
    mode: view.mode,
    revision: view.revision,
    configured: view.configured,
  };
  switch (view.status) {
    case 'stopped':
      return { ...base, status: 'stopped', reason: view.reason };
    case 'starting':
      return { ...base, status: 'starting', phase: view.phase };
    case 'running':
      return { ...base, status: 'running', ...(view.proxyPort !== undefined && { proxyPort: view.proxyPort }) };
    case 'failed':
      return { ...base, status: 'failed', phase: view.phase, error: view.error, ...(view.code !== undefined && { code: view.code }), ...(view.params !== undefined && { params: view.params }), logs: [...view.logs], logsCut: view.logsCut };
  }
}
