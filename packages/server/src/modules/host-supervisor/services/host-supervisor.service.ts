import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';

import { ISupervisorPort } from '../ports/supervisor.port.js';


/** What the server does at the app's request, and what it reports about its own start. */
@Injectable()
export class HostSupervisorService implements OnModuleDestroy {
  private readonly logger = new Logger(HostSupervisorService.name);
  private unsubscribe?: () => void;

  constructor(@Inject(ISupervisorPort) private readonly supervisor: ISupervisorPort) {}

  /**
   * On `shutdown`, closes the application, so the Nest shutdown hooks stop previews and agent processes, then exits
   * with code 0. Windows cannot deliver a signal a child process handles, so the app ends the server this way on every
   * system. Only the first request counts.
   */
  bindShutdown(close: () => Promise<void>, exit: (code: number) => void): void {
    this.unsubscribe = this.supervisor.onMessage(async (message) => {
      if (message.type !== 'shutdown') {
        return;
      }
      this.unsubscribe?.();
      this.logger.log('Shutting down at the app\'s request');
      try {
        await close();
        exit(0);
      } catch (error) {
        this.logger.error(`shutdown_failed: ${error instanceof Error ? error.message : String(error)}`);
        exit(1);
      }
    });
  }

  /** Tells the app that another program holds the port, so it can pick a free one. */
  reportListenFailure(error: unknown, port: number): void {
    if ((error as NodeJS.ErrnoException | undefined)?.code === 'EADDRINUSE') {
      this.supervisor.send({ type: 'portInUse', port });
    }
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }
}
