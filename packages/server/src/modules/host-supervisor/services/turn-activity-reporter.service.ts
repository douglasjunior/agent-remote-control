import { Inject, Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';

import { ITurnActivityPort } from '../../orchestrator/ports/turn-activity.port.js';
import { ISupervisorPort } from '../ports/supervisor.port.js';


/**
 * Tells the app how many turns are running, so it asks before a restart that would interrupt them: the count once the
 * application starts, then every change. Unsupervised, it follows nothing.
 */
@Injectable()
export class TurnActivityReporterService implements OnApplicationBootstrap, OnModuleDestroy {
  private unsubscribe?: () => void;

  constructor(
    @Inject(ISupervisorPort) private readonly supervisor: ISupervisorPort,
    @Inject(ITurnActivityPort) private readonly turnActivity: ITurnActivityPort,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.supervisor.attached) {
      return;
    }
    this.unsubscribe = this.turnActivity.onRunningTurnsChange(runningTurns => this.report(runningTurns));
    this.report(this.turnActivity.runningTurns());
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }

  private report(runningTurns: number): void {
    this.supervisor.send({ type: 'activity', runningTurns });
  }
}
