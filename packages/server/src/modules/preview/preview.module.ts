import { Module } from '@nestjs/common';

import { ProjectsModule } from '../projects/projects.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { WorkspaceModule } from '../workspace/workspace.module.js';

import { NodePreviewNetworkAdapter } from './adapters/node-preview-network.adapter.js';
import { ShellPreviewProcessAdapter } from './adapters/shell-preview-process.adapter.js';
import { IPreviewNetworkPort } from './ports/preview-network.port.js';
import { IPreviewProcessPort } from './ports/preview-process.port.js';
import { PreviewSessionsService } from './services/preview-sessions.service.js';
import { PreviewTargetService } from './services/preview-target.service.js';
import { GetPreviewUseCase } from './use-cases/get-preview.use-case.js';
import { StartPreviewUseCase } from './use-cases/start-preview.use-case.js';
import { StopPreviewUseCase } from './use-cases/stop-preview.use-case.js';


@Module({
  imports: [ProjectsModule, SettingsModule, WorkspaceModule],
  providers: [
    { provide: IPreviewProcessPort, useClass: ShellPreviewProcessAdapter },
    { provide: IPreviewNetworkPort, useClass: NodePreviewNetworkAdapter },
    PreviewSessionsService,
    PreviewTargetService,
    StartPreviewUseCase,
    GetPreviewUseCase,
    StopPreviewUseCase,
  ],
  exports: [PreviewSessionsService, StartPreviewUseCase, GetPreviewUseCase, StopPreviewUseCase],
})
export class PreviewModule {}
