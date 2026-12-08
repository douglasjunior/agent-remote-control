import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';

import { AccessTokenService } from '../../access-token/services/access-token.service.js';
import { ServerEnvironmentService } from '../../paths/services/server-environment.service.js';
import type { IServerRestartPort } from '../ports/server-restart.port.js';
import { ISupervisorPort } from '../ports/supervisor.port.js';


type Lifecycle = { readonly close: () => Promise<void>; readonly exit: (code: number) => void };

/**
 * The exit code of a restart in a container: not 0, so a restart policy of `on-failure` starts the container again as
 * `always` and `unless-stopped` do.
 */
export const CONTAINER_RESTART_EXIT_CODE = 75;

/** What the server does at the app's request, and how it asks the app to restart it. */
@Injectable()
export class HostSupervisorService implements IServerRestartPort, OnModuleDestroy {
  private readonly logger = new Logger(HostSupervisorService.name);
  private readonly unsubscribes: (() => void)[] = [];
  private lifecycle?: Lifecycle;
  private stopping = false;

  constructor(
    @Inject(ISupervisorPort) private readonly supervisor: ISupervisorPort,
    private readonly environment: ServerEnvironmentService,
    private readonly accessToken: AccessTokenService,
  ) {}

  /**
   * Tells the app that the server listens, with the port and the token its window signs in with. Sent once the server
   * listens, whatever else is on or off, so the app never waits on a channel the settings may leave off.
   */
  reportListening(): void {
    this.supervisor.send({ type: 'ready', port: this.environment.port(), token: this.accessToken.token() });
  }

  /**
   * Listens to the app: `shutdown` closes the application, so the Nest shutdown hooks stop previews and agent
   * processes, then exits with code 0 (1 when closing fails).
   * Windows cannot deliver a signal a child process handles, so the app ends the server this way on every system.
   */
  bindLifecycle(close: () => Promise<void>, exit: (code: number) => void): void {
    this.lifecycle = { close, exit };
    this.unsubscribes.push(this.supervisor.onMessage(async () => {
      await this.stop('Shutting down at the app\'s request');
    }));
  }

  /**
   * Whether `restart` starts the server again: an app supervises it, or it runs in a container, whose restart policy
   * starts a process that exited.
   */
  canRestart(): boolean {
    return this.supervisor.attached || this.environment.runsInContainer();
  }

  /** Asks the app to restart the server, or exits so the container starts it again. */
  async restart(): Promise<boolean> {
    if (this.supervisor.attached) {
      this.supervisor.send({ type: 'restart' });
      return true;
    }
    if (!this.canRestart() || !this.lifecycle) {
      return false;
    }
    await this.stop('Restarting at the user\'s request', CONTAINER_RESTART_EXIT_CODE);
    return true;
  }

  onModuleDestroy(): void {
    for (const unsubscribe of this.unsubscribes.splice(0)) {
      unsubscribe();
    }
  }

  private async stop(reason: string, code = 0): Promise<void> {
    if (this.stopping || !this.lifecycle) {
      return;
    }
    this.stopping = true;
    this.logger.log(reason);
    try {
      await this.lifecycle.close();
      this.lifecycle.exit(code);
    } catch (error) {
      this.logger.error(`shutdown_failed: ${error instanceof Error ? error.message : String(error)}`);
      this.lifecycle.exit(1);
    }
  }
}
