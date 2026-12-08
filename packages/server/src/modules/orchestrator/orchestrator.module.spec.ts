import { type TestingModule } from '@nestjs/testing';
import { describe, expect, it } from '@rstest/core';

import { useTemporaryDataDir } from '../../../test/temporary-data-dir.js';
import { createTestingModule } from '../../../test/testing-module.js';
import { IAgentAuthPort } from '../agent/ports/agent-auth.port.js';

import { SqliteAgentSettingsStoreAdapter } from './adapters/sqlite-agent-settings-store.adapter.js';
import { SqliteOpenWorkStoreAdapter } from './adapters/sqlite-open-work-store.adapter.js';
import { SqlitePreferencesStoreAdapter } from './adapters/sqlite-preferences-store.adapter.js';
import { SqliteSessionStoreAdapter } from './adapters/sqlite-session-store.adapter.js';
import { SqliteSquadStoreAdapter } from './adapters/sqlite-squad-store.adapter.js';
import { OrchestratorModule } from './orchestrator.module.js';
import { IAgentConfigurationPort } from './ports/agent-configuration.port.js';
import { IAgentSettingsStorePort } from './ports/agent-settings-store.port.js';
import { IAgentToolsPort } from './ports/agent-tools.port.js';
import { IAgentTurnPort } from './ports/agent-turn.port.js';
import { IOpenWorkStorePort } from './ports/open-work-store.port.js';
import { IPreferencesStorePort } from './ports/preferences-store.port.js';
import { ISessionStorePort } from './ports/session-store.port.js';
import { ISquadStorePort } from './ports/squad-store.port.js';
import { ITurnActivityPort } from './ports/turn-activity.port.js';
import { IUserQuestionPort } from './ports/user-question.port.js';
import { AgentCapabilitiesService } from './services/agent-capabilities.service.js';
import { AgentConfigurationService } from './services/agent-configuration.service.js';
import { AgentToolsService } from './services/agent-tools.service.js';
import { AgentTurnService } from './services/agent-turn.service.js';
import { ConversationRuntimeService } from './services/conversation-runtime.service.js';
import { UserQuestionService } from './services/user-question.service.js';


describe('OrchestratorModule', () => {
  useTemporaryDataDir();

  it('should compile the module and bind the ports to their implementations', async () => {
    const module: TestingModule = await createTestingModule({
      imports: [OrchestratorModule],
    }).compile();

    expect(module.get(ISessionStorePort)).toBeInstanceOf(SqliteSessionStoreAdapter);
    expect(module.get(IAgentSettingsStorePort)).toBeInstanceOf(SqliteAgentSettingsStoreAdapter);
    expect(module.get(ISquadStorePort)).toBeInstanceOf(SqliteSquadStoreAdapter);
    expect(module.get(IPreferencesStorePort)).toBeInstanceOf(SqlitePreferencesStoreAdapter);
    expect(module.get(IOpenWorkStorePort)).toBeInstanceOf(SqliteOpenWorkStoreAdapter);
    expect(module.get(IAgentTurnPort)).toBeInstanceOf(AgentTurnService);
    expect(module.get(IAgentConfigurationPort)).toBeInstanceOf(AgentConfigurationService);
    expect(module.get(IUserQuestionPort)).toBeInstanceOf(UserQuestionService);
    expect(module.get(IAgentToolsPort)).toBeInstanceOf(AgentToolsService);
    expect(module.get(ITurnActivityPort)).toBe(module.get(ConversationRuntimeService));
    expect(module.get(IAgentAuthPort)).toBeDefined();
    expect(module.get(AgentCapabilitiesService)).toBeInstanceOf(AgentCapabilitiesService);
    await module.close();
  });
});
