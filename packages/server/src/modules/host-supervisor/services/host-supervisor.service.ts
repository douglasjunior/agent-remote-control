import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';

import { ServerEnvironmentService } from '../../paths/services/server-environment.service.js';
import { SETTINGS_CATALOG } from '../../settings/constants/settings-catalog.constant.js';
import { ISettingsChangeNotifierPort } from '../../settings/ports/settings-change-notifier.port.js';
import { ChangeSettingsUseCase } from '../../settings/use-cases/change-settings.use-case.js';
import type { IServerRestartPort } from '../ports/server-restart.port.js';
import { ISupervisorPort } from '../ports/supervisor.port.js';


type Lifecycle = { readonly close: () => Promise<void>; readonly exit: (code: number) => void };

/** What the server does at the app's request, and what it tells the app about its own start and settings. */
@Injectable()
export class HostSupervisorService implements IServerRestartPort, OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(HostSupervisorService.name);
  private readonly unsubscribes: (() => void)[] = [];
  private lifecycle?: Lifecycle;
  private stopping = false;

  constructor(
    @Inject(ISupervisorPort) private readonly supervisor: ISupervisorPort,
    private readonly changeSettings: ChangeSettingsUseCase,
    @Inject(ISettingsChangeNotifierPort) private readonly settingsChanges: ISettingsChangeNotifierPort,
    private readonly environment: ServerEnvironmentService,
  ) {}

  /** Tells the app when a setting that applies on restart was saved, so it restarts the server with it. */
  onApplicationBootstrap(): void {
    this.unsubscribes.push(this.settingsChanges.onChange((keys) => {
      if (keys.some(key => SETTINGS_CATALOG[key].apply === 'restart')) {
        this.supervisor.send({ type: 'restart' });
      }
    }));
  }

  /**
   * Listens to the app: `shutdown` closes the application, so the Nest shutdown hooks stop previews and agent
   * processes, then exits with code 0 (1 when closing fails); `setting` saves a value as the settings page would.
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
    await this.stop('Restarting at the user\'s request');
    return true;
  }

  onModuleDestroy(): void {
    for (const unsubscribe of this.unsubscribes.splice(0)) {
      unsubscribe();
    }
  }

  private async stop(reason: string): Promise<void> {
    if (this.stopping || !this.lifecycle) {
      return;
    }
    this.stopping = true;
    this.logger.log(reason);
    try {
      await this.lifecycle.close();
      this.lifecycle.exit(0);
    } catch (error) {
      this.logger.error(`shutdown_failed: ${error instanceof Error ? error.message : String(error)}`);
      this.lifecycle.exit(1);
    }
  }
}
