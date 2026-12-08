import { Module } from '@nestjs/common';

import { AgentModule } from '../agent/agent.module.js';
import { AgentDefinitionsModule } from '../agent-definitions/agent-definitions.module.js';
import { ArtifactsModule } from '../artifacts/artifacts.module.js';
import { ChildProcessesModule } from '../child-processes/child-processes.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { LoggingModule } from '../logging/logging.module.js';
import { PathsModule } from '../paths/paths.module.js';
import { PreviewModule } from '../preview/preview.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { SpeechToTextModule } from '../speech-to-text/speech-to-text.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { WorkspaceModule } from '../workspace/workspace.module.js';

import { SqliteAgentSettingsStoreAdapter } from './adapters/sqlite-agent-settings-store.adapter.js';
import { SqliteOpenWorkStoreAdapter } from './adapters/sqlite-open-work-store.adapter.js';
import { SqlitePreferencesStoreAdapter } from './adapters/sqlite-preferences-store.adapter.js';
import { SqliteSessionStoreAdapter } from './adapters/sqlite-session-store.adapter.js';
import { SqliteSquadStoreAdapter } from './adapters/sqlite-squad-store.adapter.js';
import { IAgentConfigurationPort } from './ports/agent-configuration.port.js';
import { IAgentSettingsStorePort } from './ports/agent-settings-store.port.js';
import { IAgentToolsPort } from './ports/agent-tools.port.js';
import { IAgentTurnPort } from './ports/agent-turn.port.js';
import { IOpenWorkStorePort } from './ports/open-work-store.port.js';
import { IPreferencesStorePort } from './ports/preferences-store.port.js';
import { ISessionStorePort } from './ports/session-store.port.js';
import { ISquadStorePort } from './ports/squad-store.port.js';
import { ITurnActivityPort } from './ports/turn-activity.port.js';
import { ITurnRetryPort } from './ports/turn-retry.port.js';
import { IUserQuestionPort } from './ports/user-question.port.js';
import { AgentCapabilitiesService } from './services/agent-capabilities.service.js';
import { AgentConfigurationService } from './services/agent-configuration.service.js';
import { AgentProfileResolverService } from './services/agent-profile-resolver.service.js';
import { AgentProfilesService } from './services/agent-profiles.service.js';
import { AgentProtocolService } from './services/agent-protocol.service.js';
import { AgentRequestParserService } from './services/agent-request-parser.service.js';
import { AgentRoundService } from './services/agent-round.service.js';
import { AgentToolCatalogService } from './services/agent-tool-catalog.service.js';
import { AgentToolRequestService } from './services/agent-tool-request.service.js';
import { AgentToolSessionsService } from './services/agent-tool-sessions.service.js';
import { AgentToolsConfigService } from './services/agent-tools-config.service.js';
import { AgentToolsService } from './services/agent-tools.service.js';
import { AgentTurnService } from './services/agent-turn.service.js';
import { ArtifactPromptFormatterService } from './services/artifact-prompt-formatter.service.js';
import { CeoBoardService } from './services/ceo-board.service.js';
import { ConversationRuntimeService } from './services/conversation-runtime.service.js';
import { DelegationDetectorService } from './services/delegation-detector.service.js';
import { DelegationLimitsConfigService } from './services/delegation-limits-config.service.js';
import { DelegationSlotService } from './services/delegation-slot.service.js';
import { DelegationStatusService } from './services/delegation-status.service.js';
import { DelegationValidatorService } from './services/delegation-validator.service.js';
import { DirectChangeService } from './services/direct-change.service.js';
import { OpenWorkService } from './services/open-work.service.js';
import { QuestionParserService } from './services/question-parser.service.js';
import { QuestionTimeoutConfigService } from './services/question-timeout-config.service.js';
import { ShellCommandConfigService } from './services/shell-command-config.service.js';
import { SteeringSupportService } from './services/steering-support.service.js';
import { TaskFolderPlannerService } from './services/task-folder-planner.service.js';
import { TeamProfilesService } from './services/team-profiles.service.js';
import { TurnRetryConfigService } from './services/turn-retry-config.service.js';
import { TurnRetryService } from './services/turn-retry.service.js';
import { UserLanguageService } from './services/user-language.service.js';
import { UserQuestionQueueService } from './services/user-question-queue.service.js';
import { UserQuestionService } from './services/user-question.service.js';
import { AnswerAgentQuestionsUseCase } from './use-cases/answer-agent-questions.use-case.js';
import { ApplySquadToConversationUseCase } from './use-cases/apply-squad-to-conversation.use-case.js';
import { CancelAgentTurnUseCase } from './use-cases/cancel-agent-turn.use-case.js';
import { ConfigureAgentProfilesUseCase } from './use-cases/configure-agent-profiles.use-case.js';
import { DeleteSquadUseCase } from './use-cases/delete-squad.use-case.js';
import { ExecuteAgentTurnUseCase } from './use-cases/execute-agent-turn.use-case.js';
import { GetAgentQuotaUseCase } from './use-cases/get-agent-quota.use-case.js';
import { ListSquadsUseCase } from './use-cases/list-squads.use-case.js';
import { ReleaseTaskFoldersUseCase } from './use-cases/release-task-folders.use-case.js';
import { RestoreOpenWorkUseCase } from './use-cases/restore-open-work.use-case.js';
import { RetryCeoRoundUseCase } from './use-cases/retry-ceo-round.use-case.js';
import { RunAgentRequestsUseCase } from './use-cases/run-agent-requests.use-case.js';
import { RunAgentToolUseCase } from './use-cases/run-agent-tool.use-case.js';
import { RunDelegationUseCase } from './use-cases/run-delegation.use-case.js';
import { RunShellCommandUseCase } from './use-cases/run-shell-command.use-case.js';
import { SaveSquadUseCase } from './use-cases/save-squad.use-case.js';
import { StopArtifactWorkUseCase } from './use-cases/stop-artifact-work.use-case.js';
import { TranscribeAudioAttachmentsUseCase } from './use-cases/transcribe-audio-attachments.use-case.js';
import { UndoDirectChangeUseCase } from './use-cases/undo-direct-change.use-case.js';


@Module({
  imports: [
    AgentModule,
    AgentDefinitionsModule,
    ArtifactsModule,
    ChildProcessesModule,
    DatabaseModule,
    LoggingModule,
    PathsModule,
    PreviewModule,
    ProjectsModule,
    SettingsModule,
    SpeechToTextModule,
    StorageModule,
    WorkspaceModule,
  ],
  providers: [
    {
      provide: ISessionStorePort,
      useClass: SqliteSessionStoreAdapter,
    },
    {
      provide: IAgentSettingsStorePort,
      useClass: SqliteAgentSettingsStoreAdapter,
    },
    {
      provide: IPreferencesStorePort,
      useClass: SqlitePreferencesStoreAdapter,
    },
    { provide: ISquadStorePort, useClass: SqliteSquadStoreAdapter },
    {
      provide: IOpenWorkStorePort,
      useClass: SqliteOpenWorkStoreAdapter,
    },
    OpenWorkService,
    RestoreOpenWorkUseCase,
    AgentCapabilitiesService,
    AgentProfilesService,
    AgentProfileResolverService,
    ConversationRuntimeService,
    CeoBoardService,
    DelegationDetectorService,
    DelegationLimitsConfigService,
    DelegationSlotService,
    DelegationStatusService,
    AgentProtocolService,
    ArtifactPromptFormatterService,
    AgentRequestParserService,
    QuestionParserService,
    QuestionTimeoutConfigService,
    DirectChangeService,
    TurnRetryConfigService,
    TurnRetryService,
    ShellCommandConfigService,
    SteeringSupportService,
    UserLanguageService,
    UserQuestionQueueService,
    AgentRoundService,
    AgentToolsConfigService,
    AgentToolSessionsService,
    AgentToolCatalogService,
    AgentToolRequestService,
    RunAgentToolUseCase,
    TaskFolderPlannerService,
    DelegationValidatorService,
    TeamProfilesService,
    AnswerAgentQuestionsUseCase,
    RunDelegationUseCase,
    RetryCeoRoundUseCase,
    ExecuteAgentTurnUseCase,
    RunAgentRequestsUseCase,
    CancelAgentTurnUseCase,
    StopArtifactWorkUseCase,
    ReleaseTaskFoldersUseCase,
    UndoDirectChangeUseCase,
    GetAgentQuotaUseCase,
    RunShellCommandUseCase,
    TranscribeAudioAttachmentsUseCase,
    ConfigureAgentProfilesUseCase,
    ListSquadsUseCase,
    SaveSquadUseCase,
    DeleteSquadUseCase,
    ApplySquadToConversationUseCase,
    { provide: IAgentTurnPort, useClass: AgentTurnService },
    { provide: IAgentConfigurationPort, useClass: AgentConfigurationService },
    { provide: IUserQuestionPort, useClass: UserQuestionService },
    { provide: ITurnRetryPort, useExisting: TurnRetryService },
    { provide: IAgentToolsPort, useClass: AgentToolsService },
    { provide: ITurnActivityPort, useExisting: ConversationRuntimeService },
  ],
  exports: [
    IAgentTurnPort,
    IAgentToolsPort,
    IAgentConfigurationPort,
    IUserQuestionPort,
    ITurnRetryPort,
    ITurnActivityPort,
  ],
})
export class OrchestratorModule {}
