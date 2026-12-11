import { Module } from '@nestjs/common';

import { RuntimeSettingsModule } from '../settings/runtime-settings.module.js';

import { DataDirectoryService } from './services/data-directory.service.js';
import { ServerEnvironmentService } from './services/server-environment.service.js';
import { WorkspaceDirectoryService } from './services/workspace-directory.service.js';


@Module({
  imports: [RuntimeSettingsModule],
  providers: [DataDirectoryService, ServerEnvironmentService, WorkspaceDirectoryService],
  exports: [DataDirectoryService, ServerEnvironmentService, WorkspaceDirectoryService],
})
export class PathsModule {}
