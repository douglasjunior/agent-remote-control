import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';

import { ServerEnvironmentService } from '../../paths/services/server-environment.service.js';
import { SETTINGS_CATALOG } from '../../settings/constants/settings-catalog.constant.js';
import { ChangeSettingsUseCase } from '../../settings/use-cases/change-settings.use-case.js';
import type { IServerRestartPort } from '../ports/server-restart.port.js';
import { ISupervisorPort } from '../ports/supervisor.port.js';


type Lifecycle = { readonly close: () => Promise<void>; readonly exit: (code: number) => void };

/**
 * The exit code of a restart in a container: not 0, so a restart policy of `on-failure` starts the container again as
 * `always` and `unless-stopped` do.
 */
export const CONTAINER_RESTART_EXIT_CODE = 75;

/** What the server does at the app's request, and what it tells the app about its own start and settings. */
@Injectable()
export class HostSupervisorService implements IServerRestartPort, OnModuleDestroy {
  private readonly logger = new Logger(HostSupervisorService.name);
  private readonly unsubscribes: (() => void)[] = [];
  private lifecycle?: Lifecycle;
  private stopping = false;

  constructor(
    @Inject(ISupervisorPort) private readonly supervisor: ISupervisorPort,
    private readonly changeSettings: ChangeSettingsUseCase,
    private readonly environment: ServerEnvironmentService,
  ) {}

  /**
   * Listens to the app: `shutdown` closes the application, so the Nest shutdown hooks stop previews and agent
   * processes, then exits with code 0 (1 when closing fails); `setting` saves a value as the settings page would, and
   * asks for a restart when the value applies on restart, as the port the app picks after `portInUse`.
   * Windows cannot deliver a signal a child process handles, so the app ends the server this way on every system.
   */
  bindLifecycle(close: () => Promise<void>, exit: (code: number) => void): void {
    this.lifecycle = { close, exit };
    this.unsubscribes.push(this.supervisor.onMessage(async (message) => {
      if (message.type === 'shutdown') {
        await this.stop('Shutting down at the app\'s request');
        return;
      }
      const result = await this.changeSettings.execute({ values: { [message.key]: message.value } }, { listeningPort: this.environment.port() });
      if (!result.ok) {
        this.logger.warn(`supervisor_setting_refused: ${result.error}`);
      } else if (SETTINGS_CATALOG[message.key as keyof typeof SETTINGS_CATALOG]?.apply === 'restart') {
        this.supervisor.send({ type: 'restart' });
      }
    }));
  }

  /** Tells the app that another program holds the port, so it can pick a free one. */
  reportListenFailure(error: unknown, port: number): boolean {
    if ((error as NodeJS.ErrnoException | undefined)?.code !== 'EADDRINUSE' || !this.supervisor.attached) {
      return false;
    }
    this.supervisor.send({ type: 'portInUse', port });
    return true;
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
