import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import type { PreviewState } from '../../preview/models/preview-state.model.js';
import type { PreviewOutcome, PreviewView } from '../../preview/models/preview-view.model.js';
import { IPreviewFocusNotifierPort, type PreviewFocusEvent } from '../../preview/ports/preview-focus-notifier.port.js';
import { PreviewSessionsService } from '../../preview/services/preview-sessions.service.js';
import { GetPreviewUseCase } from '../../preview/use-cases/get-preview.use-case.js';
import { IssuePreviewTicketUseCase } from '../../preview/use-cases/issue-preview-ticket.use-case.js';
import { ListPreviewTasksUseCase } from '../../preview/use-cases/list-preview-tasks.use-case.js';
import { StartPreviewUseCase } from '../../preview/use-cases/start-preview.use-case.js';
import { StopPreviewUseCase } from '../../preview/use-cases/stop-preview.use-case.js';
import { IProjectSettingsPort } from '../../projects/ports/project-settings.port.js';
import type { IClientConnection } from '../ports/client-transport.port.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';


type PreviewCommand = Extract<ClientCommand, { type: 'preview.get' | 'preview.start' | 'preview.stop' | 'preview.rebuild' | 'preview.targets' | 'preview.ticket' }>;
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

  constructor(
    private readonly getPreview: GetPreviewUseCase,
    private readonly startPreview: StartPreviewUseCase,
    private readonly stopPreview: StopPreviewUseCase,
    private readonly listTasks: ListPreviewTasksUseCase,
    private readonly issueTicket: IssuePreviewTicketUseCase,
    private readonly sessions: PreviewSessionsService,
    @Inject(IProjectSettingsPort) private readonly projectSettings: IProjectSettingsPort,
    private readonly registry: WebConnectionRegistryService,
    @Inject(IPreviewFocusNotifierPort) private readonly focusNotifier: IPreviewFocusNotifierPort,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = this.sessions.onChange(state => void this.broadcast(state));
    this.unsubscribeFocus = this.focusNotifier.onFocus(event => this.broadcastFocus(event));
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
    this.unsubscribeFocus?.();
  }

  async handle(connection: IClientConnection, command: PreviewCommand): Promise<void> {
    if (command.type === 'preview.targets') {
      connection.send({ type: 'preview.targets', conversationId: command.conversationId, taskIds: [...await this.listTasks.execute(command.conversationId)] });
      return;
    }
    if (command.type === 'preview.ticket') {
      const outcome = await this.issueTicket.execute(command);
      connection.send(outcome.ok
        ? { type: 'preview.ticket', project: command.project, ...(command.task !== undefined && { task: command.task }), port: outcome.port, ticket: outcome.ticket }
        : { type: 'preview.refused', project: command.project, ...(command.task !== undefined && { task: command.task }), mode: 'dev', reason: outcome.error });
      return;
    }
    const outcome = await this.outcome(command);
    connection.send(outcome.ok ? toEvent(outcome.view) : refusal(command, outcome.error));
  }

  private outcome(command: TargetCommand): Promise<PreviewOutcome> {
    switch (command.type) {
      case 'preview.get':
        return this.getPreview.execute(command);
      case 'preview.start':
        return this.startPreview.execute(command);
      case 'preview.rebuild':
        return this.startPreview.execute({ project: command.project, task: command.task, mode: 'bundled', rebuild: true });
      case 'preview.stop':
        return this.stopPreview.execute(command);
    }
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

  private async broadcast(state: PreviewState): Promise<void> {
    try {
      const { setupCommand, devCommand, buildCommand, outputDir, workingDir, recordedBy } = await this.projectSettings.get(state.project);
      this.registry.broadcast(toEvent({ ...state, setupCommand, devCommand, buildCommand, outputDir, workingDir, recordedBy }));
    } catch (error) {
      this.logger.error(`preview_broadcast_failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

function refusal(command: TargetCommand, reason: string): ServerEvent {
  const mode = command.type === 'preview.rebuild' ? 'bundled' : command.mode;
  return {
    type: 'preview.refused',
    project: command.project,
    ...(command.task !== undefined && { task: command.task }),
    ...(mode !== undefined && { mode }),
    reason,
  };
}

function toEvent(view: PreviewView): ServerEvent {
  return {
    type: 'preview.state',
    project: view.project,
    ...(view.task !== undefined && { task: view.task }),
    mode: view.mode,
    status: view.status,
    ...(view.phase !== undefined && { phase: view.phase }),
    ...(view.proxyPort !== undefined && { proxyPort: view.proxyPort }),
    revision: view.revision,
    ...(view.error !== undefined && { error: view.error }),
    ...(view.logs !== undefined && { logs: [...view.logs] }),
    setupCommand: view.setupCommand,
    devCommand: view.devCommand,
    buildCommand: view.buildCommand,
    outputDir: view.outputDir,
    workingDir: view.workingDir,
    recordedBy: view.recordedBy,
  };
}
