import { Module } from '@nestjs/common';

import { ArtifactsModule } from '../artifacts/artifacts.module.js';
import { ChildProcessesModule } from '../child-processes/child-processes.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { RemoteModule } from '../remote/remote.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { WorkspaceModule } from '../workspace/workspace.module.js';

import { LocalPreviewBundleAdapter } from './adapters/local-preview-bundle.adapter.js';
import { NodePreviewNetworkAdapter } from './adapters/node-preview-network.adapter.js';
import { NodePreviewProxyAdapter } from './adapters/node-preview-proxy.adapter.js';
import { NodePreviewUpstreamAdapter } from './adapters/node-preview-upstream.adapter.js';
import { ShellPreviewProcessAdapter } from './adapters/shell-preview-process.adapter.js';
import { SqlitePreviewChoiceAdapter } from './adapters/sqlite-preview-choice.adapter.js';
import { IPreviewBundlePort } from './ports/preview-bundle.port.js';
import { IPreviewChoicePort } from './ports/preview-choice.port.js';
import { IPreviewFocusNotifierPort } from './ports/preview-focus-notifier.port.js';
import { IPreviewNetworkPort } from './ports/preview-network.port.js';
import { IPreviewProcessPort } from './ports/preview-process.port.js';
import { IPreviewProxyPort } from './ports/preview-proxy.port.js';
import { IPreviewReleasePort } from './ports/preview-release.port.js';
import { IPreviewReloadNotifierPort } from './ports/preview-reload-notifier.port.js';
import { IPreviewUpstreamPort } from './ports/preview-upstream.port.js';
import { PreviewChangesService } from './services/preview-changes.service.js';
import { PreviewFocusNotifierService } from './services/preview-focus-notifier.service.js';
import { PreviewOutputService } from './services/preview-output.service.js';
import { PreviewReloadNotifierService } from './services/preview-reload-notifier.service.js';
import { PreviewRunsService } from './services/preview-runs.service.js';
import { PreviewTargetService } from './services/preview-target.service.js';
import { PreviewTunnelService } from './services/preview-tunnel.service.js';
import { PreviewVariablesChangesService } from './services/preview-variables-changes.service.js';
import { PreviewVariablesService } from './services/preview-variables.service.js';
import { ChoosePreviewUseCase } from './use-cases/choose-preview.use-case.js';
import { IssuePreviewTicketUseCase } from './use-cases/issue-preview-ticket.use-case.js';
import { ListPreviewChoicesUseCase } from './use-cases/list-preview-choices.use-case.js';
import { ListPreviewTasksUseCase } from './use-cases/list-preview-tasks.use-case.js';
import { OpenPreviewUseCase } from './use-cases/open-preview.use-case.js';
import { ShowPreviewUseCase } from './use-cases/show-preview.use-case.js';
import { StartPreviewUseCase } from './use-cases/start-preview.use-case.js';
import { WatchPreviewOutputUseCase } from './use-cases/watch-preview-output.use-case.js';


@Module({
  imports: [ArtifactsModule, ChildProcessesModule, DatabaseModule, ProjectsModule, RemoteModule, SettingsModule, WorkspaceModule],
  providers: [
    { provide: IPreviewProcessPort, useClass: ShellPreviewProcessAdapter },
    { provide: IPreviewNetworkPort, useClass: NodePreviewNetworkAdapter },
    { provide: IPreviewProxyPort, useClass: NodePreviewProxyAdapter },
    { provide: IPreviewBundlePort, useClass: LocalPreviewBundleAdapter },
    { provide: IPreviewUpstreamPort, useClass: NodePreviewUpstreamAdapter },
    { provide: IPreviewChoicePort, useClass: SqlitePreviewChoiceAdapter },
    { provide: IPreviewFocusNotifierPort, useClass: PreviewFocusNotifierService },
    { provide: IPreviewReloadNotifierPort, useClass: PreviewReloadNotifierService },
    PreviewOutputService,
    PreviewVariablesService,
    PreviewRunsService,
    { provide: IPreviewReleasePort, useExisting: PreviewRunsService },
    PreviewChangesService,
    PreviewVariablesChangesService,
    PreviewTunnelService,
    PreviewTargetService,
    StartPreviewUseCase,
    ShowPreviewUseCase,
    OpenPreviewUseCase,
    ListPreviewTasksUseCase,
    ListPreviewChoicesUseCase,
    ChoosePreviewUseCase,
    IssuePreviewTicketUseCase,
    WatchPreviewOutputUseCase,
  ],
  exports: [
    IPreviewChoicePort,
    IPreviewFocusNotifierPort,
    IPreviewReloadNotifierPort,
    IPreviewReleasePort,
    PreviewRunsService,
    PreviewTargetService,
    StartPreviewUseCase,
    ShowPreviewUseCase,
    OpenPreviewUseCase,
    ListPreviewTasksUseCase,
    ListPreviewChoicesUseCase,
    ChoosePreviewUseCase,
    IssuePreviewTicketUseCase,
    WatchPreviewOutputUseCase,
  ],
})
export class PreviewModule {}
