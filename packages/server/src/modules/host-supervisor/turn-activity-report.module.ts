import { Module } from '@nestjs/common';

import { OrchestratorModule } from '../orchestrator/orchestrator.module.js';

import { HostSupervisorModule } from './host-supervisor.module.js';
import { TurnActivityReporterService } from './services/turn-activity-reporter.service.js';


/**
 * Reports the running turns to the app. A module of its own: the orchestrator depends on `HostSupervisorModule` through
 * the preview, remote and way-in modules, so that module cannot import the orchestrator.
 */
@Module({
  imports: [HostSupervisorModule, OrchestratorModule],
  providers: [TurnActivityReporterService],
})
export class TurnActivityReportModule {}
