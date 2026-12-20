import { Module } from '@nestjs/common';

import { AccessTokenModule } from '../access-token/access-token.module.js';
import { AgentModule } from '../agent/agent.module.js';
import { AgentDefinitionsModule } from '../agent-definitions/agent-definitions.module.js';
import { ArtifactsModule } from '../artifacts/artifacts.module.js';
import { ChildProcessesModule } from '../child-processes/child-processes.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { DiscordModule } from '../discord/discord.module.js';
import { HostSupervisorModule } from '../host-supervisor/host-supervisor.module.js';
import { LoggingModule } from '../logging/logging.module.js';
import { OrchestratorModule } from '../orchestrator/orchestrator.module.js';
import { PathsModule } from '../paths/paths.module.js';
import { PreviewModule } from '../preview/preview.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { PushModule } from '../push/push.module.js';
import { IRemoteClientTransportPort } from '../remote/ports/remote-client-transport.port.js';
import { RemoteModule } from '../remote/remote.module.js';
import { RequirementsModule } from '../requirements/requirements.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { SpeechToTextModule } from '../speech-to-text/speech-to-text.module.js';
import { WayInModule } from '../way-in/way-in.module.js';
import { WorkspaceModule } from '../workspace/workspace.module.js';

import { CombinedClientTransportAdapter } from './adapters/combined-client-transport.adapter.js';
import { SqliteConversationStoreAdapter } from './adapters/sqlite-conversation-store.adapter.js';
import { SqlitePromptHistoryAdapter } from './adapters/sqlite-prompt-history.adapter.js';
import { WsClientTransportAdapter } from './adapters/ws-client-transport.adapter.js';
import { WebConnectionHandler } from './handlers/web-connection.handler.js';
import { IClientTransportPort } from './ports/client-transport.port.js';
import { IConversationStorePort } from './ports/conversation-store.port.js';
import { IPromptHistoryPort } from './ports/prompt-history.port.js';
import { ConversationEntryService } from './services/conversation-entry.service.js';
import { WebAgentAuthService } from './services/web-agent-auth.service.js';
import { WebAgentAvailabilityService } from './services/web-agent-availability.service.js';
import { WebAgentQuotaService } from './services/web-agent-quota.service.js';
import { WebArtifactsService } from './services/web-artifacts.service.js';
import { WebConnectionRegistryService } from './services/web-connection-registry.service.js';
import { WebConversationEventsService } from './services/web-conversation-events.service.js';
import { WebConversationTurnsService } from './services/web-conversation-turns.service.js';
import { WebConversationUploadsService } from './services/web-conversation-uploads.service.js';
import { WebDraftOwnersService } from './services/web-draft-owners.service.js';
import { WebFileSearchSessionsService } from './services/web-file-search-sessions.service.js';
import { WebPreviewOutputService } from './services/web-preview-output.service.js';
import { WebPreviewService } from './services/web-preview.service.js';
import { WebProjectPreviewService } from './services/web-project-preview.service.js';
import { WebProjectVariablesService } from './services/web-project-variables.service.js';
import { WebProjectsService } from './services/web-projects.service.js';
import { WebPushService } from './services/web-push.service.js';
import { WebRemoteLinkService } from './services/web-remote-link.service.js';
import { WebRequirementsService } from './services/web-requirements.service.js';
import { WebSettingsService } from './services/web-settings.service.js';
import { WebShellStatusService } from './services/web-shell-status.service.js';
import { WebSkillsService } from './services/web-skills.service.js';
import { WebSpeechService } from './services/web-speech.service.js';
import { WebSquadsService } from './services/web-squads.service.js';
import { WebUploadLimitsService } from './services/web-upload-limits.service.js';
import { WebUploadSessionsService } from './services/web-upload-sessions.service.js';
import { AnswerConversationQuestionUseCase } from './use-cases/answer-conversation-question.use-case.js';
import { ApplyConversationSquadUseCase } from './use-cases/apply-conversation-squad.use-case.js';
import { ArchiveConversationUseCase } from './use-cases/archive-conversation.use-case.js';
import { CancelConversationTurnUseCase } from './use-cases/cancel-conversation-turn.use-case.js';
import { CreateConversationUseCase } from './use-cases/create-conversation.use-case.js';
import { DiscardDraftConversationUseCase } from './use-cases/discard-draft-conversation.use-case.js';
import { FinishRestoredQuestionTimeoutUseCase } from './use-cases/finish-restored-question-timeout.use-case.js';
import { GetConversationHistoryUseCase } from './use-cases/get-conversation-history.use-case.js';
import { GetConversationProfilesUseCase } from './use-cases/get-conversation-profiles.use-case.js';
import { ListAgentOptionsUseCase } from './use-cases/list-agent-options.use-case.js';
import { ListConversationsUseCase } from './use-cases/list-conversations.use-case.js';
import { ListEarlierConversationEntriesUseCase } from './use-cases/list-earlier-conversation-entries.use-case.js';
import { ListPendingQuestionsUseCase } from './use-cases/list-pending-questions.use-case.js';
import { ListPromptHistoryUseCase } from './use-cases/list-prompt-history.use-case.js';
import { RenameConversationUseCase } from './use-cases/rename-conversation.use-case.js';
import { ResumeConversationWorkUseCase } from './use-cases/resume-conversation-work.use-case.js';
import { RetryConversationTurnUseCase } from './use-cases/retry-conversation-turn.use-case.js';
import { SendConversationMessageUseCase } from './use-cases/send-conversation-message.use-case.js';
import { SetConversationProfilesUseCase } from './use-cases/set-conversation-profiles.use-case.js';
import { SweepAbandonedDraftsUseCase } from './use-cases/sweep-abandoned-drafts.use-case.js';
import { WebStaticModule } from './web-static.module.js';


@Module({
  imports: [
    AccessTokenModule,
    AgentDefinitionsModule,
    AgentModule,
    RequirementsModule,
    ArtifactsModule,
    ChildProcessesModule,
    DatabaseModule,
    DiscordModule,
    HostSupervisorModule,
    LoggingModule,
    OrchestratorModule,
    PathsModule,
    PushModule,
    PreviewModule,
    ProjectsModule,
    RemoteModule,
    SettingsModule,
    SpeechToTextModule,
    WayInModule,
    WebStaticModule,
    WorkspaceModule,
  ],
  providers: [
    WsClientTransportAdapter,
    {
      provide: IClientTransportPort,
      useFactory: (local: WsClientTransportAdapter, remote: IClientTransportPort) =>
        new CombinedClientTransportAdapter([local, remote]),
      inject: [WsClientTransportAdapter, IRemoteClientTransportPort],
    },
    { provide: IConversationStorePort, useClass: SqliteConversationStoreAdapter },
    { provide: IPromptHistoryPort, useClass: SqlitePromptHistoryAdapter },
    WebAgentQuotaService,
    WebAgentAuthService,
    WebAgentAvailabilityService,
    WebRequirementsService,
    WebArtifactsService,
    WebPreviewService,
    WebProjectsService,
    WebSkillsService,
    WebSquadsService,
    WebSettingsService,
    WebSpeechService,
    WebShellStatusService,
    WebDraftOwnersService,
    WebPushService,
    WebConnectionRegistryService,
    ConversationEntryService,
    WebConversationEventsService,
    WebConversationTurnsService,
    WebConversationUploadsService,
    WebFileSearchSessionsService,
    WebPreviewOutputService,
    WebProjectPreviewService,
    WebProjectVariablesService,
    WebUploadLimitsService,
    WebRemoteLinkService,
    WebUploadSessionsService,
    CreateConversationUseCase,
    ListConversationsUseCase,
    DiscardDraftConversationUseCase,
    SweepAbandonedDraftsUseCase,
    ListPendingQuestionsUseCase,
    GetConversationHistoryUseCase,
    ListEarlierConversationEntriesUseCase,
    SendConversationMessageUseCase,
    ResumeConversationWorkUseCase,
    FinishRestoredQuestionTimeoutUseCase,
    CancelConversationTurnUseCase,
    ListAgentOptionsUseCase,
    GetConversationProfilesUseCase,
    SetConversationProfilesUseCase,
    ApplyConversationSquadUseCase,
    AnswerConversationQuestionUseCase,
    RetryConversationTurnUseCase,
    ListPromptHistoryUseCase,
    RenameConversationUseCase,
    ArchiveConversationUseCase,
    WebConnectionHandler,
  ],
  exports: [WebConnectionRegistryService],
})
export class WebModule {}
