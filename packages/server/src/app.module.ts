import { Module } from '@nestjs/common';

import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AgentModule } from './modules/agent/agent.module.js';
import { AgentDefinitionsModule } from './modules/agent-definitions/agent-definitions.module.js';
import { DiscordModule } from './modules/discord/discord.module.js';
import { HostSupervisorModule } from './modules/host-supervisor/host-supervisor.module.js';
import { TurnActivityReportModule } from './modules/host-supervisor/turn-activity-report.module.js';
import { LegacyImportModule } from './modules/legacy-import/legacy-import.module.js';
import { LoggingModule } from './modules/logging/logging.module.js';
import { McpModule } from './modules/mcp/mcp.module.js';
import { OrchestratorModule } from './modules/orchestrator/orchestrator.module.js';
import { loadBootSettings } from './modules/settings/utils/boot-settings.util.js';
import { WayInModule } from './modules/way-in/way-in.module.js';
import { WebModule } from './modules/web/web.module.js';
import { WorkspaceModule } from './modules/workspace/workspace.module.js';


@Module({
  imports: [
    LoggingModule,
    LegacyImportModule,
    AgentModule,
    OrchestratorModule,
    AgentDefinitionsModule,
    WorkspaceModule,
    DiscordModule,
    McpModule,
    HostSupervisorModule,
    TurnActivityReportModule,
    WayInModule,
    ...(loadBootSettings().get('WEB_ENABLED') ? [WebModule] : []),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
