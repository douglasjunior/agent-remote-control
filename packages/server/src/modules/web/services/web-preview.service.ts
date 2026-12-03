import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import type { PreviewState } from '../../preview/models/preview-state.model.js';
import type { PreviewOutcome, PreviewView } from '../../preview/models/preview-view.model.js';
import { PreviewSessionsService } from '../../preview/services/preview-sessions.service.js';
import { GetPreviewUseCase } from '../../preview/use-cases/get-preview.use-case.js';
import { StartPreviewUseCase } from '../../preview/use-cases/start-preview.use-case.js';
import { StopPreviewUseCase } from '../../preview/use-cases/stop-preview.use-case.js';
import { IProjectSettingsPort } from '../../projects/ports/project-settings.port.js';
import type { IClientConnection } from '../ports/client-transport.port.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';


type PreviewCommand = Extract<ClientCommand, { type: 'preview.get' | 'preview.start' | 'preview.stop' }>;

/**
 * The previews of the projects for the web channel: the requester gets the answer to its command, and every
 * connection hears each change of state, whoever caused it (a stop for being idle included).
 */
@Injectable()
export class WebPreviewService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WebPreviewService.name);
  private unsubscribe?: () => void;

  constructor(
    private readonly getPreview: GetPreviewUseCase,
    private readonly startPreview: StartPreviewUseCase,
    private readonly stopPreview: StopPreviewUseCase,
    private readonly sessions: PreviewSessionsService,
    @Inject(IProjectSettingsPort) private readonly projectSettings: IProjectSettingsPort,
    private readonly registry: WebConnectionRegistryService,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = this.sessions.onChange(state => void this.broadcast(state));
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }

  async handle(connection: IClientConnection, command: PreviewCommand): Promise<void> {
    connection.send(this.answer(command.project, await this.outcome(command)));
  }

  private outcome(command: PreviewCommand): Promise<PreviewOutcome> {
    switch (command.type) {
      case 'preview.get':
        return this.getPreview.execute({ project: command.project });
      case 'preview.start':
        return this.startPreview.execute({ project: command.project, command: command.command });
      case 'preview.stop':
        return this.stopPreview.execute({ project: command.project });
    }
  }

  private answer(project: string, outcome: PreviewOutcome): ServerEvent {
    return outcome.ok ? toEvent(outcome.view) : { type: 'preview.refused', project, reason: outcome.error };
  }

  private async broadcast(state: PreviewState): Promise<void> {
    try {
      const { devCommand } = await this.projectSettings.get(state.project);
      this.registry.broadcast(toEvent({ ...state, devCommand }));
    } catch (error) {
      this.logger.error(`preview_broadcast_failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

function toEvent(view: PreviewView): ServerEvent {
  return {
    type: 'preview.state',
    project: view.project,
    status: view.status,
    ...(view.url !== undefined && { url: view.url }),
    ...(view.error !== undefined && { error: view.error }),
    ...(view.logs !== undefined && { logs: [...view.logs] }),
    devCommand: view.devCommand,
  };
}
