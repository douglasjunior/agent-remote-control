import { ArtifactCounterEntity } from '../../artifacts/entities/artifact-counter.entity.js';
import { ArtifactDependencyEntity } from '../../artifacts/entities/artifact-dependency.entity.js';
import { ArtifactHistoryChangeEntity } from '../../artifacts/entities/artifact-history-change.entity.js';
import { ArtifactHistoryEntity } from '../../artifacts/entities/artifact-history.entity.js';
import { ArtifactProjectEntity } from '../../artifacts/entities/artifact-project.entity.js';
import { ArtifactPullRequestEntity } from '../../artifacts/entities/artifact-pull-request.entity.js';
import { ArtifactRefinementEntity } from '../../artifacts/entities/artifact-refinement.entity.js';
import { ArtifactSectionEntity } from '../../artifacts/entities/artifact-section.entity.js';
import { ArtifactEntity } from '../../artifacts/entities/artifact.entity.js';
import { AgentProfileEntity } from '../../orchestrator/entities/agent-profile.entity.js';
import { AgentSessionEntity } from '../../orchestrator/entities/agent-session.entity.js';
import { AgentSettingsEntity } from '../../orchestrator/entities/agent-settings.entity.js';
import { OpenWorkEntity } from '../../orchestrator/entities/open-work.entity.js';
import { PreferencesEntity } from '../../orchestrator/entities/preferences.entity.js';
import { SessionEntity } from '../../orchestrator/entities/session.entity.js';
import { SquadProfileEntity } from '../../orchestrator/entities/squad-profile.entity.js';
import { SquadEntity } from '../../orchestrator/entities/squad.entity.js';
import { PreviewChoiceEntity } from '../../preview/entities/preview-choice.entity.js';
import { ProjectPreviewPortEntity } from '../../projects/entities/project-preview-port.entity.js';
import { ProjectPreviewEntity } from '../../projects/entities/project-preview.entity.js';
import { ProjectServiceVariableEntity } from '../../projects/entities/project-service-variable.entity.js';
import { PushSubscriptionEntity } from '../../push/entities/push-subscription.entity.js';
import { SettingEntity } from '../../settings/entities/setting.entity.js';
import { ConversationEntryEntity } from '../../web/entities/conversation-entry.entity.js';
import { ConversationEntity } from '../../web/entities/conversation.entity.js';
import { PromptHistoryEntity } from '../../web/entities/prompt-history.entity.js';
import { LegacyImportEntity } from '../entities/legacy-import.entity.js';
import { CreateLegacyImport1795150000000 } from '../migrations/1795150000000-create-legacy-import.migration.js';
import { CreateWebHistory1795150145081 } from '../migrations/1795150145081-create-web-history.migration.js';
import { CreateSettings1795160000000 } from '../migrations/1795160000000-create-settings.migration.js';
import { CreateAgentSettings1795170000000 } from '../migrations/1795170000000-create-agent-settings.migration.js';
import { CreateSquads1795180000000 } from '../migrations/1795180000000-create-squads.migration.js';
import { CreateArtifacts1795190000000 } from '../migrations/1795190000000-create-artifacts.migration.js';
import { CreateSessions1795200000000 } from '../migrations/1795200000000-create-sessions.migration.js';
import { CreateOpenWork1795210000000 } from '../migrations/1795210000000-create-open-work.migration.js';
import { AddOpenWorkUpdates1795220000000 } from '../migrations/1795220000000-add-open-work-updates.migration.js';
import { AddAgentSessionPromptHash1795230000000 } from '../migrations/1795230000000-add-agent-session-prompt-hash.migration.js';
import { AddArtifactProjects1795240000000 } from '../migrations/1795240000000-add-artifact-projects.migration.js';
import { KeyFeatureSessionsToRoot1795250000000 } from '../migrations/1795250000000-key-feature-sessions-to-root.migration.js';
import { CreatePushSubscriptions1795260000000 } from '../migrations/1795260000000-create-push-subscriptions.migration.js';
import { CreateProjectSettings1795263000000 } from '../migrations/1795263000000-create-project-settings.migration.js';
import { AddAgentSessionCwd1795270000000 } from '../migrations/1795270000000-add-agent-session-cwd.migration.js';
import { AddProjectBuildSettings1795280000000 } from '../migrations/1795280000000-add-project-build-settings.migration.js';
import { AddProjectCommandMetadata1795290000000 } from '../migrations/1795290000000-add-project-command-metadata.migration.js';
import { AddProjectPreviewPort1795300000000 } from '../migrations/1795300000000-add-project-preview-port.migration.js';
import { DropProjectRecordedBy1795310000000 } from '../migrations/1795310000000-drop-project-recorded-by.migration.js';
import { AddArtifactQuickLane1795320000000 } from '../migrations/1795320000000-add-artifact-quick-lane.migration.js';
import { DropArtifactLane1795330000000 } from '../migrations/1795330000000-drop-artifact-lane.migration.js';
import { AddConversationDraft1795340000000 } from '../migrations/1795340000000-add-conversation-draft.migration.js';
import { AddArtifactHistoryCodes1795350000000 } from '../migrations/1795350000000-add-artifact-history-codes.migration.js';
import { CreateProjectPreview1795360000000 } from '../migrations/1795360000000-create-project-preview.migration.js';
import { DropRetiredSettings1795370000000 } from '../migrations/1795370000000-drop-retired-settings.migration.js';
import { AddPreviewPrepareCommand1795380000000 } from '../migrations/1795380000000-add-preview-prepare-command.migration.js';
import { AddPreviewCleanupCommand1795390000000 } from '../migrations/1795390000000-add-preview-cleanup-command.migration.js';
import { CreateProjectServiceVariable1795400000000 } from '../migrations/1795400000000-create-project-service-variable.migration.js';
import { CreatePreviewChoice1795410000000 } from '../migrations/1795410000000-create-preview-choice.migration.js';


/** Every entity of the database, whichever module owns it. */
export const DATABASE_ENTITIES = [
  LegacyImportEntity, ConversationEntity, ConversationEntryEntity, PromptHistoryEntity, SettingEntity, PreferencesEntity, AgentSettingsEntity, AgentProfileEntity, SquadEntity, SquadProfileEntity,
  ArtifactEntity, ArtifactRefinementEntity, ArtifactSectionEntity, ArtifactDependencyEntity, ArtifactProjectEntity, ArtifactPullRequestEntity, ArtifactHistoryEntity,
  ArtifactHistoryChangeEntity, ArtifactCounterEntity, SessionEntity, AgentSessionEntity, OpenWorkEntity, PushSubscriptionEntity, ProjectPreviewEntity, ProjectPreviewPortEntity, ProjectServiceVariableEntity, PreviewChoiceEntity,
];

/** Every migration, oldest first. A migration once released is never edited: a schema change is a new migration. */
export const DATABASE_MIGRATIONS = [CreateLegacyImport1795150000000, CreateWebHistory1795150145081, CreateSettings1795160000000, CreateAgentSettings1795170000000, CreateSquads1795180000000, CreateArtifacts1795190000000, CreateSessions1795200000000, CreateOpenWork1795210000000, AddOpenWorkUpdates1795220000000, AddAgentSessionPromptHash1795230000000, AddArtifactProjects1795240000000, KeyFeatureSessionsToRoot1795250000000, CreatePushSubscriptions1795260000000, CreateProjectSettings1795263000000, AddAgentSessionCwd1795270000000, AddProjectBuildSettings1795280000000, AddProjectCommandMetadata1795290000000, AddProjectPreviewPort1795300000000, DropProjectRecordedBy1795310000000, AddArtifactQuickLane1795320000000, DropArtifactLane1795330000000, AddConversationDraft1795340000000, AddArtifactHistoryCodes1795350000000, CreateProjectPreview1795360000000, DropRetiredSettings1795370000000, AddPreviewPrepareCommand1795380000000, AddPreviewCleanupCommand1795390000000, CreateProjectServiceVariable1795400000000, CreatePreviewChoice1795410000000];
