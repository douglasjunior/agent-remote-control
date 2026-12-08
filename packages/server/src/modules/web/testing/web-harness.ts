import { StubAgentConfigurationPort } from '../../orchestrator/testing/stub-agent-configuration.port.js';
import { StubAgentTurnPort } from '../../orchestrator/testing/stub-agent-turn.port.js';
import { StubTurnRetryPort } from '../../orchestrator/testing/stub-turn-retry.port.js';
import { StubUserQuestionPort } from '../../orchestrator/testing/stub-user-question.port.js';
import { FakePushNotifier } from '../../push/testing/fake-push-notifier.js';
import { StubWorkspacePort } from '../../workspace/testing/stub-workspace.port.js';
import { ConversationEntryService } from '../services/conversation-entry.service.js';
import { WebConnectionRegistryService } from '../services/web-connection-registry.service.js';
import { WebConversationEventsService } from '../services/web-conversation-events.service.js';
import { WebConversationTurnsService } from '../services/web-conversation-turns.service.js';
import { WebDraftOwnersService } from '../services/web-draft-owners.service.js';

import { FakeClientConnection } from './fake-client-connection.js';
import { FakeConversationStore } from './fake-conversation-store.js';
import { FakePromptHistory } from './fake-prompt-history.js';
import { FakeWorkspaceFileSearch } from './fake-workspace-file-search.js';
import { FakeWorkspaceUpload } from './fake-workspace-upload.js';


/** Real events service and registry over a fake store, stubbed orchestrator ports and one observer connection. */
export function createWebHarness() {
  const store = new FakeConversationStore();
  const registry = new WebConnectionRegistryService();
  const push = new FakePushNotifier();
  const events = new WebConversationEventsService(store, registry, new ConversationEntryService(), push);
  const agentTurn = new StubAgentTurnPort();
  const configuration = new StubAgentConfigurationPort();
  const questions = new StubUserQuestionPort();
  const turnRetry = new StubTurnRetryPort();
  const turns = new WebConversationTurnsService(events, store, questions, agentTurn, new ConversationEntryService());
  const workspace = new StubWorkspacePort();
  const promptHistory = new FakePromptHistory();
  const fileSearch = new FakeWorkspaceFileSearch();
  const uploads = new FakeWorkspaceUpload();
  const draftOwners = new WebDraftOwnersService();
  const observer = new FakeClientConnection('observer');
  registry.register(observer);
  return { store, registry, events, push, turns, agentTurn, configuration, questions, turnRetry, workspace, promptHistory, fileSearch, uploads, draftOwners, observer };
}
