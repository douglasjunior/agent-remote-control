import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { IUserShellPort } from '../../child-processes/ports/user-shell.port.js';
import type { IClientConnection } from '../ports/client-transport.port.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';


type ShellStatusEvent = Extract<ServerEvent, { type: 'shell.status' }>;

/**
 * Whether the commands of the projects and agents run with the functions and aliases of the user's shell, so the page
 * can say why a command they define is missing: each connection hears it once the read of the shell in flight has
 * ended, and every connection hears it again when a later read changes it.
 */
@Injectable()
export class WebShellStatusService implements OnModuleInit, OnModuleDestroy {
  private unsubscribe?: () => void;
  /** The status the connections last heard, so a read that changes nothing is not broadcast. */
  private last = '';

  constructor(
    @Inject(IUserShellPort) private readonly userShell: IUserShellPort,
    private readonly registry: WebConnectionRegistryService,
  ) {}

  onModuleInit(): void {
    this.last = JSON.stringify(this.event());
    this.unsubscribe = this.userShell.onRead(() => {
      const event = this.event();
      const text = JSON.stringify(event);
      if (text !== this.last) {
        this.last = text;
        this.registry.broadcast(event);
      }
    });
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }

  async sendTo(connection: IClientConnection): Promise<void> {
    await this.userShell.settled();
    connection.send(this.event());
  }

  private event(): ShellStatusEvent {
    return { type: 'shell.status', problem: this.userShell.problem() };
  }
}
