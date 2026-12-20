import { Logger } from '@nestjs/common';

import { AccessTokenService } from '../../access-token/services/access-token.service.js';
import { StubAgentAuthPort } from '../../agent/testing/stub-agent-auth.port.js';
import { ListAgentAvailabilityUseCase } from '../../agent/use-cases/list-agent-availability.use-case.js';
import { TaskFlowService } from '../../artifacts/services/task-flow.service.js';
import { createArtifactsService } from '../../artifacts/testing/artifacts-service.fixture.js';
import { StubProcessRunner } from '../../child-processes/testing/stub-process-runner.port.js';
import { StubUserShell } from '../../child-processes/testing/stub-user-shell.js';
import { ConversationLogContextService } from '../../logging/services/conversation-log-context.service.js';
import type { SquadView } from '../../orchestrator/models/squad.model.js';
import { StubAgentPortFactory } from '../../orchestrator/testing/stub-agent-port-factory.js';
import { buildStubProfile } from '../../orchestrator/testing/stub-agent-settings-store.js';
import { StubAgentSkillsPort } from '../../orchestrator/testing/stub-agent-skills.port.js';
import { dataDirectoryAt, serverEnvironmentOf } from '../../paths/testing/fixed-directories.js';
import { createPreviewKit } from '../../preview/testing/create-preview-kit.js';
import { PREVIEW_NOT_CONFIGURED_ERROR } from '../../preview/use-cases/start-preview.use-case.js';
import { previewService } from '../../projects/testing/project-preview.fixture.js';
import { EditPreviewCommandsUseCase } from '../../projects/use-cases/edit-preview-commands.use-case.js';
import { ListVariableKeysUseCase } from '../../projects/use-cases/list-variable-keys.use-case.js';
import { ReadProjectPreviewUseCase } from '../../projects/use-cases/read-project-preview.use-case.js';
import { ReadProjectVariablesUseCase } from '../../projects/use-cases/read-project-variables.use-case.js';
import { SaveProjectVariablesUseCase } from '../../projects/use-cases/save-project-variables.use-case.js';
import { StubGitAvailability } from '../../requirements/testing/stub-git-availability.js';
import { StubRequirementCatalog } from '../../requirements/testing/stub-requirement-catalog.js';
import { CheckRequirementsUseCase } from '../../requirements/use-cases/check-requirements.use-case.js';
import { InstallRequirementUseCase } from '../../requirements/use-cases/install-requirement.use-case.js';
import { RuntimeSettingsService } from '../../settings/services/runtime-settings.service.js';
import { SpeechCatalogService } from '../../speech-to-text/services/speech-catalog.service.js';
import { speechDevicesOf } from '../../speech-to-text/testing/speech-device.fixture.js';
import { StubSpeechSetup } from '../../speech-to-text/testing/stub-speech-setup.js';
import { InMemoryLockedFilesFake } from '../../storage/testing/in-memory-locked-files.fake.js';
import { StubFileSystem } from '../../storage/testing/stub-file-system.port.js';
import { wayInLinksOf } from '../../way-in/testing/way-in.fixture.js';
import { GetLanAccessUseCase } from '../../way-in/use-cases/get-lan-access.use-case.js';
import { TaskFoldersChangeNotifierService } from '../../workspace/services/task-folders-change-notifier.service.js';
import { StubTaskFoldersPort } from '../../workspace/testing/stub-task-folders.port.js';
import { ConversationEntryService } from '../services/conversation-entry.service.js';
import { WebAgentAuthService } from '../services/web-agent-auth.service.js';
import { WebAgentAvailabilityService } from '../services/web-agent-availability.service.js';
import { WebAgentQuotaService } from '../services/web-agent-quota.service.js';
import { WebArtifactsService } from '../services/web-artifacts.service.js';
import { WebConversationUploadsService } from '../services/web-conversation-uploads.service.js';
import { WebFileSearchSessionsService } from '../services/web-file-search-sessions.service.js';
import { WebPreviewOutputService } from '../services/web-preview-output.service.js';
import { WebPreviewService } from '../services/web-preview.service.js';
import { WebProjectPreviewService } from '../services/web-project-preview.service.js';
import { WebProjectVariablesService } from '../services/web-project-variables.service.js';
import { WebRequirementsService } from '../services/web-requirements.service.js';
import { WebShellStatusService } from '../services/web-shell-status.service.js';
import { WebSkillsService } from '../services/web-skills.service.js';
import { WebSpeechService } from '../services/web-speech.service.js';
import { WebSquadsService } from '../services/web-squads.service.js';
import { WebUploadSessionsService } from '../services/web-upload-sessions.service.js';
import { configuredSettings } from '../testing/configured-settings.js';
import { FakeClientConnection, FakeClientTransport } from '../testing/fake-client-connection.js';
import { createRemoteLink } from '../testing/remote-link.fixture.js';
import { createWebHarness } from '../testing/web-harness.js';
import { createWebPush } from '../testing/web-push.fixture.js';
import { createWebSettings } from '../testing/web-settings.fixture.js';
import { AnswerConversationQuestionUseCase } from '../use-cases/answer-conversation-question.use-case.js';
import { ApplyConversationSquadUseCase } from '../use-cases/apply-conversation-squad.use-case.js';
import { ArchiveConversationUseCase } from '../use-cases/archive-conversation.use-case.js';
import { CancelConversationTurnUseCase } from '../use-cases/cancel-conversation-turn.use-case.js';
import { CreateConversationUseCase } from '../use-cases/create-conversation.use-case.js';
import { DiscardDraftConversationUseCase } from '../use-cases/discard-draft-conversation.use-case.js';
import { GetConversationHistoryUseCase } from '../use-cases/get-conversation-history.use-case.js';
import { GetConversationProfilesUseCase } from '../use-cases/get-conversation-profiles.use-case.js';
import { ListAgentOptionsUseCase } from '../use-cases/list-agent-options.use-case.js';
import { ListConversationsUseCase } from '../use-cases/list-conversations.use-case.js';
import { ListEarlierConversationEntriesUseCase } from '../use-cases/list-earlier-conversation-entries.use-case.js';
import { ListPendingQuestionsUseCase } from '../use-cases/list-pending-questions.use-case.js';
import { ListPromptHistoryUseCase } from '../use-cases/list-prompt-history.use-case.js';
import { RenameConversationUseCase } from '../use-cases/rename-conversation.use-case.js';
import { ResumeConversationWorkUseCase } from '../use-cases/resume-conversation-work.use-case.js';
import { RetryConversationTurnUseCase } from '../use-cases/retry-conversation-turn.use-case.js';
import { SendConversationMessageUseCase } from '../use-cases/send-conversation-message.use-case.js';
import { SetConversationProfilesUseCase } from '../use-cases/set-conversation-profiles.use-case.js';

import { AUTH_FAILED_CLOSE_CODE, AUTH_TIMEOUT_MS, WebConnectionHandler } from './web-connection.handler.js';


const OBSERVER_ONLY = 1;
const OBSERVER_AND_CLIENT = 2;
const SPEECH_STATUS = {
  type: 'speech.status',
  setup: { state: 'ready' },
  model: 'small',
  models: expect.arrayContaining([{ name: 'small', bytes: expect.any(Number), recommended: expect.any(Boolean) }]),
  device: null,
  unusableGpu: null,
  platform: process.platform,
};
const UPLOAD_LIMITS = { type: 'upload.limits', maxBytes: 10 * 1024 * 1024, maxAttachments: 10 };

describe('WebConnectionHandler', () => {
  let transport: FakeClientTransport;
  let harness: ReturnType<typeof createWebHarness>;
  let skills: StubAgentSkillsPort;
  let handler: WebConnectionHandler;
  const logContext = new ConversationLogContextService();
  let connection: FakeClientConnection;
  let agentAuth: StubAgentAuthPort;
  let settings: ReturnType<typeof createWebSettings>;
  let push: ReturnType<typeof createWebPush>;
  let speechSetup: StubSpeechSetup;
  let remoteLink: ReturnType<typeof createRemoteLink>;
  let previewKit: ReturnType<typeof createPreviewKit>;

  beforeEach(() => {
    rs.useFakeTimers();
    rs.stubEnv('WEB_ACCESS_TOKEN', 'secret');
    transport = new FakeClientTransport();
    harness = createWebHarness();
    skills = new StubAgentSkillsPort();
    const { store, events, agentTurn, configuration, questions, turnRetry, workspace, promptHistory, fileSearch, uploads } = harness;
    const getProfiles = new GetConversationProfilesUseCase(configuration);
    const conversationUploads = new WebConversationUploadsService(workspace, uploads);
    agentAuth = new StubAgentAuthPort();
    const webAgentAuth = new WebAgentAuthService(agentAuth, harness.registry);
    const agentFactory = new StubAgentPortFactory();
    agentFactory.agents = [{ agentId: 'claude', displayName: 'Claude Code' }];
    agentFactory.unavailableAgentIds.add('claude');
    settings = createWebSettings(configuration, harness.registry);
    push = createWebPush();
    const sendMessage = new SendConversationMessageUseCase(agentTurn, configuration, turnRetry, events, store, workspace, promptHistory, conversationUploads, harness.turns, new ConversationEntryService(), settings.uploadLimits);
    const resumeWork = new ResumeConversationWorkUseCase(agentTurn, workspace, events, harness.turns, new ConversationEntryService());
    const accessToken = new AccessTokenService(dataDirectoryAt('/unused'), new InMemoryLockedFilesFake(), new RuntimeSettingsService());
    remoteLink = createRemoteLink(harness.registry);
    remoteLink.web.onModuleInit();
    previewKit = createPreviewKit();
    const previews = new WebPreviewService(
      previewKit.open,
      previewKit.start,
      previewKit.listTasks,
      previewKit.issueTicket,
      previewKit.choose,
      previewKit.listChoices,
      previewKit.runs,
      previewKit.projectPreviews,
      harness.registry,
      previewKit.focusNotifier,
      previewKit.reloadNotifier,
      previewKit.choices,
      new TaskFoldersChangeNotifierService(),
    );
    speechSetup = new StubSpeechSetup();
    const webSpeech = new WebSpeechService(speechSetup, new SpeechCatalogService(), speechDevicesOf().devices, settings.runtime, settings.service, harness.registry);
    handler = new WebConnectionHandler(
      transport,
      store,
      accessToken,
      harness.registry,
      events,
      new ListConversationsUseCase(store),
      new CreateConversationUseCase(store, harness.draftOwners),
      new GetConversationHistoryUseCase(store, events, questions, agentTurn, new ConversationEntryService()),
      new ListEarlierConversationEntriesUseCase(store, events),
      sendMessage,
      new CancelConversationTurnUseCase(agentTurn, events, new ConversationEntryService()),
      new ListAgentOptionsUseCase(configuration),
      getProfiles,
      new SetConversationProfilesUseCase(configuration, getProfiles, events),
      new AnswerConversationQuestionUseCase(questions, events, resumeWork, conversationUploads, new ConversationEntryService()),
      resumeWork,
      new RetryConversationTurnUseCase(turnRetry, events),
      new ListPromptHistoryUseCase(promptHistory),
      new WebFileSearchSessionsService(fileSearch),
      new WebPreviewOutputService(previewKit.watchOutput),
      new WebProjectPreviewService(new ReadProjectPreviewUseCase(previewKit.workspace, previewKit.projectPreviews), new EditPreviewCommandsUseCase(previewKit.workspace, previewKit.projectPreviews)),
      new WebProjectVariablesService(
        new ReadProjectVariablesUseCase(previewKit.workspace, previewKit.variablesPort),
        new SaveProjectVariablesUseCase(previewKit.workspace, previewKit.variablesPort),
        new ListVariableKeysUseCase(previewKit.workspace, previewKit.variablesPort),
        previewKit.variablesPort,
        previewKit.projectPreviews,
        harness.registry,
      ),
      new WebUploadSessionsService(uploads, settings.uploadLimits),
      settings.uploadLimits,
      new WebAgentQuotaService(agentTurn),
      webAgentAuth,
      logContext,
      new WebArtifactsService(createArtifactsService({ conversationId: 'web-1' }).service, store, harness.registry, new TaskFlowService(new StubTaskFoldersPort())),
      workspace,
      new RenameConversationUseCase(store, events),
      new ArchiveConversationUseCase(store, events),
      new WebSkillsService(skills, harness.registry),
      settings.service,
      new WebSquadsService(configuration, harness.registry),
      new ApplyConversationSquadUseCase(configuration, getProfiles, events),
      remoteLink.web,
      new GetLanAccessUseCase(wayInLinksOf({ accessToken, environment: serverEnvironmentOf(3000, '/app/web'), addresses: ['192.168.1.20'] })),
      new ListPendingQuestionsUseCase(events, store),
      push.service,
      previews,
      new WebAgentAvailabilityService(new ListAgentAvailabilityUseCase(agentFactory, new StubUserShell()), webAgentAuth),
      new WebRequirementsService(
        new CheckRequirementsUseCase(new StubFileSystem(), new StubUserShell(), new StubProcessRunner(), new StubGitAvailability(), new StubRequirementCatalog('linux')),
        new InstallRequirementUseCase(new StubProcessRunner(), new StubRequirementCatalog('linux')),
      ),
      webSpeech,
      new DiscardDraftConversationUseCase(store, uploads, harness.draftOwners),
      harness.draftOwners,
      new WebShellStatusService(new StubUserShell(), harness.registry),
    );
    handler.onModuleInit();
    connection = new FakeClientConnection();
    transport.connect(connection);
  });

  afterEach(() => {
    rs.useRealTimers();
    rs.unstubAllEnvs();
  });

  it('should authenticate a correct token, tell it the upload limits and the shell status and register the connection', async () => {
    connection.receive({ type: 'auth', token: 'secret' });
    await rs.advanceTimersByTimeAsync(0);

    expect(connection.sent).toEqual([{ type: 'auth.ok' }, UPLOAD_LIMITS, SPEECH_STATUS, { type: 'shell.status', problem: null }]);
    expect(harness.registry.size).toBe(OBSERVER_AND_CLIENT);
  });

  it('should answer the heartbeat of an authenticated connection', async () => {
    connection.receive({ type: 'auth', token: 'secret' });
    await rs.advanceTimersByTimeAsync(0);
    connection.receive({ type: 'ping' });

    expect(connection.sent).toEqual([{ type: 'auth.ok' }, UPLOAD_LIMITS, SPEECH_STATUS, { type: 'shell.status', problem: null }, { type: 'pong' }]);
  });

  it('should not close an authenticated connection when the timeout elapses', () => {
    connection.receive({ type: 'auth', token: 'secret' });
    rs.advanceTimersByTime(AUTH_TIMEOUT_MS);

    expect(connection.closedWith).toBeUndefined();
  });

  it('should reject a wrong token with close code 4401', () => {
    connection.receive({ type: 'auth', token: 'wrong' });

    expect(connection.sent).toEqual([{ type: 'auth.failed' }]);
    expect(connection.closedWith?.code).toBe(AUTH_FAILED_CLOSE_CODE);
    expect(harness.registry.size).toBe(OBSERVER_ONLY);
  });

  it('should reject when no auth command arrives in time', () => {
    rs.advanceTimersByTime(AUTH_TIMEOUT_MS);

    expect(connection.sent).toEqual([{ type: 'auth.failed' }]);
    expect(connection.closedWith?.code).toBe(AUTH_FAILED_CLOSE_CODE);
  });

  it('should reject any other first command without routing it', () => {
    connection.receive({ type: 'conversation.list' });

    expect(connection.sent).toEqual([{ type: 'auth.failed' }]);
    expect(connection.closedWith?.code).toBe(AUTH_FAILED_CLOSE_CODE);
  });

  it('should ignore messages received after a rejection', () => {
    connection.receive({ type: 'auth', token: 'wrong' });
    connection.receive({ type: 'auth', token: 'secret' });

    expect(connection.sent).toEqual([{ type: 'auth.failed' }]);
    expect(harness.registry.size).toBe(OBSERVER_ONLY);
  });

  it('should cancel the timeout when the connection closes', () => {
    connection.simulateClose();
    rs.advanceTimersByTime(AUTH_TIMEOUT_MS);

    expect(connection.sent).toEqual([]);
  });

  it('should answer an invalid command from an authenticated connection with an error', () => {
    connection.receive({ type: 'auth', token: 'secret' });
    connection.receive({ type: 'nope' });

    expect(connection.sent[3]).toMatchObject({ type: 'error', message: 'Invalid command' });
    expect(connection.closedWith).toBeUndefined();
  });

  describe('routing after authentication', () => {
    const settle = async () => {
      for (let pass = 0; pass < 10; pass += 1) {
        await rs.advanceTimersByTimeAsync(0);
      }
    };
    const sent = () => connection.sent.slice(4);

    beforeEach(async () => {
      connection.receive({ type: 'auth', token: 'secret' });
      await settle();
    });

    it('should answer questions.pending with the questions waiting in every conversation', async () => {
      harness.store.seed('web-1', 'New conversation', true);
      await harness.events.publishEntry('web-1', {
        id: 'q1', at: '2026-01-01T00:00:00.000Z', type: 'question', askerRole: 'DEVELOPER', askerRoleName: 'Developer',
        text: 'Which branch?', options: [], number: 1, total: 1, closed: false,
      });
      connection.sent.length = 4;

      connection.receive({ type: 'questions.pending' });
      await settle();

      expect(sent()).toEqual([
        {
          type: 'questions.pending',
          questions: [expect.objectContaining({ conversationId: 'web-1', entryId: 'q1', text: 'Which branch?', askerRoleName: 'Developer' })],
        },
      ]);
    });

    it('should answer remote.link.get with the link remote access runs under, or null while it is off', async () => {
      connection.receive({ type: 'remote.link.get' });
      await settle();
      expect(sent()).toEqual([{ type: 'remote.link', link: null }]);

      await remoteLink.link.publish('https://arc.example.com/i/abc#fp=x&token=y');
      connection.receive({ type: 'remote.link.get' });

      await rs.waitFor(() => expect(sent().at(-1)).toEqual({ type: 'remote.link', link: 'https://arc.example.com/i/abc#fp=x&token=y' }));
    });

    it('should answer lan.access.get on the server\'s machine with the LAN links, which carry the token', async () => {
      connection.receive({ type: 'lan.access.get' });
      await settle();

      expect(sent()).toEqual([{ type: 'lan.access', access: { state: 'network', links: ['http://192.168.1.20:3000/#token=secret'] } }]);
    });

    it.each([{ viaRemote: true }, { fromNetwork: true }])('should withhold the LAN links from a page on another device (%o)', async (traits) => {
      const elsewhere = Object.assign(new FakeClientConnection('elsewhere'), traits);
      transport.connect(elsewhere);
      elsewhere.receive({ type: 'auth', token: 'secret' });
      await settle();
      elsewhere.receive({ type: 'lan.access.get' });
      await settle();

      expect(elsewhere.sent.slice(4)).toEqual([{ type: 'lan.access', access: { state: 'withheld' } }]);
    });

    it('should answer quota.get to the requester with the reports and their time', async () => {
      const reports = [{ agent: { id: 'cursor', name: 'Cursor' }, status: 'unsupported' as const }];
      harness.agentTurn.quotaReports = reports;

      connection.receive({ type: 'quota.get' });
      await settle();

      expect(sent()).toEqual([{ type: 'quota.report', reports, fetchedAt: new Date().toISOString() }]);
    });

    it('should pass the refresh of quota.get on, ignoring the reports it remembers', async () => {
      connection.receive({ type: 'quota.get' });
      await settle();
      const reports = [{ agent: { id: 'cursor', name: 'Cursor' }, status: 'failed' as const }];
      harness.agentTurn.quotaReports = reports;

      connection.receive({ type: 'quota.get', refresh: true });
      await settle();

      expect(sent().at(-1)).toMatchObject({ type: 'quota.report', reports });
    });

    it('should answer quota.failed, never an error event, when the usage cannot be read', async () => {
      const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      harness.agentTurn.throwOnQuota = true;

      connection.receive({ type: 'quota.get' });
      await settle();

      expect(sent()).toEqual([{ type: 'quota.failed' }]);
      expect(warn).toHaveBeenCalledWith('quota_failed: quota down');
      warn.mockRestore();
    });

    it('should answer auth.status to the requester with the agents and their time', async () => {
      const agents = [{ agentId: 'claude', displayName: 'Claude Code', status: 'unauthenticated' as const }];
      agentAuth.infos = agents;

      connection.receive({ type: 'auth.status' });
      await settle();

      expect(sent()).toEqual([{ type: 'auth.status', agents, fetchedAt: new Date().toISOString() }]);
    });

    it('should pass the refresh of auth.status on, ignoring the state it remembers', async () => {
      connection.receive({ type: 'auth.status' });
      await settle();
      agentAuth.infos = [{ agentId: 'codex', displayName: 'OpenAI Codex', status: 'authenticated' }];

      connection.receive({ type: 'auth.status', refresh: true });
      await settle();

      expect(sent().at(-1)).toMatchObject({ type: 'auth.status', agents: agentAuth.infos });
    });

    it('should answer auth.status.failed, never an error event, when the state cannot be read', async () => {
      const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      agentAuth.statusError = new Error('probe down');

      connection.receive({ type: 'auth.status' });
      await settle();

      expect(sent()).toEqual([{ type: 'auth.status.failed' }]);
      expect(warn).toHaveBeenCalledWith('auth_status_failed: probe down');
      warn.mockRestore();
    });

    it('should start a login on auth.login and forward its progress, logging the command type only', async () => {
      const log = rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

      connection.receive({ type: 'auth.login', agentId: 'claude' });
      await settle();
      agentAuth.emit('claude', { kind: 'url', url: 'https://claude.com/oauth' });

      expect(agentAuth.started).toEqual(['claude']);
      expect(sent()).toEqual([{ type: 'auth.login', agentId: 'claude', event: { kind: 'url', url: 'https://claude.com/oauth' } }]);
      expect(log).toHaveBeenCalledWith('[Command] auth.login');
      log.mockRestore();
    });

    it('should hand a pasted code to the login without logging it', async () => {
      const log = rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

      connection.receive({ type: 'auth.input', agentId: 'claude', text: 'abc#def' });
      await settle();

      expect(agentAuth.inputs).toEqual([{ agentId: 'claude', text: 'abc#def' }]);
      expect(sent()).toEqual([]);
      expect(log).not.toHaveBeenCalled();
      log.mockRestore();
    });

    it('should fail the login on screen when no login waits for the pasted code', async () => {
      agentAuth.inputAccepted = false;

      connection.receive({ type: 'auth.input', agentId: 'claude', text: 'abc#def' });
      await settle();

      expect(sent()).toMatchObject([{ type: 'auth.login', agentId: 'claude', event: { kind: 'failed', reason: 'No login is waiting for a code.' } }]);
    });

    it('should answer agents.availability with whether each agent is installed', async () => {
      connection.receive({ type: 'agents.availability', refresh: true });
      await settle();

      expect(sent()).toContainEqual({
        type: 'agents.availability',
        agents: [{ agentId: 'claude', displayName: 'Claude Code', installed: false, instructionsUrl: 'https://code.claude.com/docs/en/setup' }],
      });
    });

    it('should answer requirements.get, and refuse requirements.install where the system offers none, logging the install by type only', async () => {
      const log = rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

      connection.receive({ type: 'requirements.get' });
      await settle();
      connection.receive({ type: 'requirements.install', name: 'xcode-clt' });
      await settle();

      expect(sent()).toEqual(expect.arrayContaining([
        expect.objectContaining({ type: 'requirements', git: { ok: true }, installable: [] }),
        { type: 'requirements.install', name: 'xcode-clt', state: 'failed', code: 'requirement.unavailable', error: 'This install is not available on this system.' },
      ]));
      expect(log).toHaveBeenCalledWith('[Command] requirements.install');
      log.mockRestore();
    });

    it('should route the speech commands to the setup, logging them by type only', async () => {
      const log = rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

      connection.receive({ type: 'speech.install' });
      connection.receive({ type: 'speech.cancel' });
      connection.receive({ type: 'speech.remove' });
      await settle();

      expect(speechSetup.calls).toEqual(['install', 'cancel', 'remove']);
      expect(log).toHaveBeenCalledWith('[Command] speech.install');
      log.mockRestore();
    });

    it('should cancel a login on auth.cancel', async () => {
      connection.receive({ type: 'auth.cancel', agentId: 'claude' });
      await settle();

      expect(agentAuth.cancelled).toEqual(['claude']);
    });

    it('should rename and archive a conversation, telling every connection, the requester included', async () => {
      harness.store.seed('web-1', 'Old title', true);
      const other = new FakeClientConnection('other');
      transport.connect(other);
      other.receive({ type: 'auth', token: 'secret' });

      connection.receive({ type: 'conversation.rename', conversationId: 'web-1', title: 'Login flow' });
      await settle();
      connection.receive({ type: 'conversation.archive', conversationId: 'web-1', archived: true });
      await settle();
      connection.receive({ type: 'conversation.archive', conversationId: 'web-1', archived: false });
      await settle();

      const updates = sent().filter(event => event.type === 'conversation.updated');
      expect(updates).toEqual([
        { type: 'conversation.updated', conversation: expect.objectContaining({ id: 'web-1', title: 'Login flow', updatedAt: '2026-01-01T00:00:00.000Z' }) },
        { type: 'conversation.updated', conversation: expect.objectContaining({ title: 'Login flow', archivedAt: '2026-01-03T00:00:00.000Z' }) },
        { type: 'conversation.updated', conversation: expect.not.objectContaining({ archivedAt: expect.anything() }) },
      ]);
      expect(other.sent.filter(event => event.type === 'conversation.updated')).toHaveLength(3);
    });

    it('should answer projects.list with the project folders of the workspace', async () => {
      harness.workspace.folders = ['shop', 'web'];

      connection.receive({ type: 'projects.list' });
      await settle();

      expect(sent()).toEqual([{ type: 'projects.list', projects: ['shop', 'web'] }]);
    });

    it('should answer preview commands, refusing an unknown project', async () => {
      harness.workspace.folders = ['shop'];

      connection.receive({ type: 'preview.open', project: 'shop' });
      await settle();
      connection.receive({ type: 'preview.open', project: 'missing' });
      await settle();
      connection.receive({ type: 'preview.retry', project: 'shop' });
      await settle();

      expect(sent()).toMatchObject([
        { type: 'preview.state', project: 'shop', mode: 'dev', configured: false, previews: [], state: { status: 'stopped', reason: 'not-started' } },
        { type: 'preview.refused', project: 'missing', reason: 'Unknown project "missing"' },
        { type: 'preview.refused', project: 'shop', reason: PREVIEW_NOT_CONFIGURED_ERROR.error, code: 'preview.notConfigured' },
      ]);
    });

    it('should route the choice of a preview of a conversation, and refuse one of an unknown conversation', async () => {
      harness.store.seed('web-1');
      await previewKit.projectPreviews.save('shop', { setup: [], services: [previewService({ name: 'site', command: 'site --port {port}', web: true })] });

      connection.receive({ type: 'preview.choose', conversationId: 'web-1', project: 'shop', service: 'site' });
      await settle();
      connection.receive({ type: 'preview.choices', conversationId: 'web-1' });
      await settle();
      connection.receive({ type: 'preview.choices', conversationId: 'web-missing' });
      await settle();

      expect(sent()).toMatchObject([
        { type: 'preview.choices', conversationId: 'web-1', choices: { shop: 'site' } },
        { type: 'error', message: 'Unknown conversation', conversationId: 'web-missing' },
      ]);
    });

    it('should route the commands of a project\'s recorded preview', async () => {
      connection.receive({ type: 'project.preview.get', requestId: 'r1', project: 'notes' });
      await settle();
      connection.receive({ type: 'project.preview.save', requestId: 'r2', project: 'notes', revision: 'x', commands: { setup: [], services: [] } });
      await settle();

      expect(sent()).toEqual([
        { type: 'project.preview', requestId: 'r1', project: 'notes', commands: null, revision: null },
        { type: 'project.preview.result', requestId: 'r2', project: 'notes', result: { outcome: 'conflict', commands: null, revision: null } },
      ]);
    });

    it('should route the commands of a project\'s variables and log a save by its type only', async () => {
      const log = rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

      connection.receive({ type: 'project.variables.get', requestId: 'r1', project: 'missing' });
      await settle();
      connection.receive({ type: 'project.variables.keys', requestId: 'r2', project: 'missing' });
      await settle();
      connection.receive({ type: 'project.variables.save', requestId: 'r3', project: 'missing', revision: 'x', services: [{ service: 'api', variables: [{ key: 'TOKEN', value: 's3cret-value' }] }] });
      await settle();

      const refused = { outcome: 'refused', reason: 'Unknown project "missing"', code: 'preview.unknownProject', params: { project: 'missing' } };
      expect(sent()).toEqual([
        { type: 'project.variables.result', requestId: 'r1', project: 'missing', result: refused },
        { type: 'project.variables.result', requestId: 'r2', project: 'missing', result: refused },
        { type: 'project.variables.result', requestId: 'r3', project: 'missing', result: refused },
      ]);
      expect(log).toHaveBeenCalledWith('[Command] project.variables.save');
      expect(JSON.stringify(log.mock.calls)).not.toContain('s3cret-value');
    });

    it('should route the readings of preview output', async () => {
      connection.receive({ type: 'preview.output.watch', watchId: 'w1', project: 'shop', mode: 'dev', source: { kind: 'setup', step: 'install' } });
      await settle();
      connection.receive({ type: 'preview.output.unwatch', watchId: 'w1' });
      await settle();

      expect(sent()).toEqual([{ type: 'preview.output.refused', watchId: 'w1', reason: 'This preview has no output named "setup:install"', code: 'preview.unknownOutput', params: { source: 'setup:install' } }]);
    });

    it('should list the skills and read one, or tell that no skill has the name', async () => {
      skills.listing = [{ name: 'api-testing', description: 'API.', roles: ['QA'], builtIn: true }];
      skills.skills = { QA: [{ name: 'api-testing', description: 'API.', content: '# API' }] };

      connection.receive({ type: 'skills.list' });
      await settle();
      connection.receive({ type: 'skill.get', name: 'api-testing' });
      await settle();
      connection.receive({ type: 'skill.get', name: 'missing' });
      await settle();

      expect(sent()).toEqual([
        { type: 'skills.list', skills: [{ name: 'api-testing', description: 'API.', roles: ['QA'], builtIn: true }] },
        { type: 'skill.detail', name: 'api-testing', skill: { name: 'api-testing', description: 'API.', roles: ['QA'], builtIn: true, content: '# API' } },
        { type: 'skill.detail', name: 'missing', skill: null },
      ]);
    });

    it('should delete a custom skill, telling every connection, and refuse one that is not custom', async () => {
      skills.listing = [
        { name: 'api-testing', description: 'API.', roles: ['QA'], builtIn: true },
        { name: 'electron-testing', description: 'Electron.', roles: ['QA'], builtIn: false },
      ];

      connection.receive({ type: 'skill.delete', requestId: 'r1', name: 'electron-testing' });
      await settle();
      connection.receive({ type: 'skill.delete', requestId: 'r2', name: 'api-testing' });
      await settle();

      expect(skills.deleted).toEqual(['electron-testing']);
      expect(sent()).toMatchObject([
        { type: 'skill.deleted', name: 'electron-testing' },
        { type: 'skill.result', requestId: 'r1', ok: true },
        { type: 'skill.result', requestId: 'r2', ok: false, error: 'No custom skill is named "api-testing".' },
      ]);
    });

    it('should answer the settings, save and reset them for every connection, and answer each change to its requester', async () => {
      const log = rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

      connection.receive({ type: 'settings.get' });
      await settle();
      const [initial] = sent() as [{ type: string; settings: { key: string }[] }];
      connection.receive({ type: 'settings.set', requestId: 'r1', changes: { DISCORD_BOT_TOKEN: 'secret-token' } });
      await settle();
      connection.receive({ type: 'settings.reset', requestId: 'r2', keys: ['DISCORD_BOT_TOKEN'] });
      await settle();
      connection.receive({ type: 'settings.set', requestId: 'r3', changes: { NODE_ENV: 'test' } });
      await settle();
      connection.receive({ type: 'settings.reset', requestId: 'r4', keys: ['NODE_ENV'] });
      await settle();

      expect(initial).toMatchObject({ type: 'settings', settings: expect.arrayContaining([expect.objectContaining({ key: 'USER_LANGUAGE' })]) });
      expect(sent().slice(1).map(event => event.type)).toEqual(['settings', 'settings.result', 'settings', 'settings.result', 'settings.result', 'settings.result']);
      expect(sent().filter(event => event.type === 'settings.result')).toMatchObject([
        { type: 'settings.result', requestId: 'r1', ok: true },
        { type: 'settings.result', requestId: 'r2', ok: true },
        { type: 'settings.result', requestId: 'r3', ok: false, error: 'Unknown setting: NODE_ENV' },
        { type: 'settings.result', requestId: 'r4', ok: false, error: 'Unknown setting: NODE_ENV' },
      ]);
      expect(settings.store.saved).toEqual({});
      expect(log).toHaveBeenCalledWith('[Command] settings.set');
      expect(JSON.stringify([...log.mock.calls, ...sent()])).not.toContain('secret-token');
    });

    it('should restart the server, answering only a refusal', async () => {
      connection.receive({ type: 'server.restart', requestId: 'r1' });
      await settle();
      settings.serverRestart.available = true;
      connection.receive({ type: 'server.restart', requestId: 'r2' });
      await settle();

      expect(sent()).toMatchObject([{ type: 'settings.result', requestId: 'r1', ok: false, error: 'This server cannot restart itself. Stop it and start it again to apply the settings.' }]);
      expect(settings.serverRestart.restarts).toBe(1);
    });

    it('should tell every connection the upload limits when a setting behind them changes', async () => {
      connection.receive({ type: 'settings.set', requestId: 'r1', changes: { WEB_UPLOAD_MAX_MB: 25, LOG_RETENTION_DAYS: 7 } });
      await settle();
      connection.receive({ type: 'settings.set', requestId: 'r2', changes: { LOG_RETENTION_DAYS: 9 } });
      await settle();

      const limits = sent().filter(event => event.type === 'upload.limits');
      expect(limits).toEqual([{ type: 'upload.limits', maxBytes: 25 * 1024 * 1024, maxAttachments: 10 }]);
      expect(harness.observer.sent).toContainEqual(limits[0]);
    });

    it('should test a Discord bot token and answer the requester', async () => {
      connection.receive({ type: 'settings.discord.test', token: 'typed', guildId: '' });
      await settle();

      expect(sent()).toEqual([{ type: 'settings.discord.test.result', ok: true, botName: 'arc-bot' }]);
      expect(settings.tester.tests).toEqual([{ token: 'typed', guildId: undefined }]);
    });

    it('should answer the push key, keep a device subscription and forget it, logging the commands by type only', async () => {
      const log = rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
      const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/phone', keys: { p256dh: 'p', auth: 'secret-auth' } };

      connection.receive({ type: 'push.key' });
      await settle();
      connection.receive({ type: 'push.subscribe', requestId: 'r1', subscription });
      await settle();
      expect(await push.store.list()).toEqual([subscription]);
      connection.receive({ type: 'push.unsubscribe', requestId: 'r2', endpoint: subscription.endpoint });
      await settle();

      expect(sent()).toEqual([
        { type: 'push.key', enabled: true, publicKey: expect.any(String) },
        { type: 'push.result', requestId: 'r1', ok: true },
        { type: 'push.result', requestId: 'r2', ok: true },
      ]);
      expect(await push.store.list()).toEqual([]);
      expect(log).toHaveBeenCalledWith('[Command] push.subscribe');
      expect(JSON.stringify(log.mock.calls)).not.toContain('secret-auth');
    });

    it('should create, list, read, update, comment on and delete the artifacts of a conversation', async () => {
      harness.store.seed('web-1');
      const command = { conversationId: 'web-1', requestId: 'r' };

      connection.receive({ type: 'artifact.create', ...command, artifact: { type: 'task', title: 'Login', projectName: 'shop', refinements: { technical: true } } });
      await settle();
      connection.receive({ type: 'artifacts.list', conversationId: 'web-1' });
      await settle();
      connection.receive({ type: 'artifact.update', ...command, id: 'T-1', changes: { title: 'Sign in', sections: { overview: 'Why' } } });
      await settle();
      connection.receive({ type: 'artifact.comment', ...command, id: 'T-1', text: 'Looks right' });
      await settle();
      connection.receive({ type: 'artifact.get', conversationId: 'web-1', id: 'T-1' });
      await settle();
      connection.receive({ type: 'artifact.delete', ...command, id: 'T-1' });
      await settle();
      connection.receive({ type: 'artifact.get', conversationId: 'web-1', id: 'T-1' });
      await settle();

      const events = sent();
      expect(events).toContainEqual({ type: 'artifact.result', conversationId: 'web-1', requestId: 'r', ok: true, id: 'T-1' });
      expect(events).toContainEqual({ type: 'artifacts.list', conversationId: 'web-1', artifacts: [expect.objectContaining({ id: 'T-1', status: 'backlog', refinement: { business: 'skipped', design: 'skipped', technical: 'pending' } })] });
      expect(events).toContainEqual({ type: 'artifact.detail', conversationId: 'web-1', artifact: expect.objectContaining({ title: 'Sign in', sections: { overview: 'Why' } }) });
      expect(events.at(-1)).toMatchObject({ type: 'error', message: 'Unknown artifact "T-1".', code: 'artifact.unknown', params: { id: 'T-1' }, conversationId: 'web-1' });
    });

    it('should answer a refused artifact change to the requester', async () => {
      harness.store.seed('web-1');

      connection.receive({ type: 'artifact.update', conversationId: 'web-1', requestId: 'r', id: 'T-9', changes: { status: 'done' } });
      await settle();

      expect(sent()).toMatchObject([{ type: 'artifact.result', conversationId: 'web-1', requestId: 'r', ok: false, error: 'Unknown artifact "T-9".' }]);
    });

    it('should answer conversation.list with the conversations that are not drafts', async () => {
      harness.store.seed('web-1');
      harness.store.seed('web-2');
      harness.store.drafts.add('web-2');

      connection.receive({ type: 'conversation.list' });
      await settle();

      expect(sent()).toEqual([{ type: 'conversation.list', conversations: [expect.objectContaining({ id: 'web-1' })] }]);
    });

    it('should answer conversation.create to the requester only, since a draft is not listed', async () => {
      const other = new FakeClientConnection('other');
      transport.connect(other);
      other.receive({ type: 'auth', token: 'secret' });

      connection.receive({ type: 'conversation.create', requestId: 'r1', draft: true });
      await settle();

      expect(sent()).toEqual([{ type: 'conversation.created', requestId: 'r1', conversation: expect.objectContaining({ id: 'web-1' }) }]);
      expect(other.sent.filter(event => event.type === 'conversation.updated')).toEqual([]);
      expect(await harness.store.isDraft('web-1')).toBe(true);
    });

    it('should create a regular conversation without the draft flag', async () => {
      connection.receive({ type: 'conversation.create', requestId: 'r1' });
      await settle();

      expect(await harness.store.isDraft('web-1')).toBe(false);
    });

    it('should discard a draft this connection created with its uploads on conversation.discard, and leave other conversations', async () => {
      const other = new FakeClientConnection('other');
      transport.connect(other);
      other.receive({ type: 'auth', token: 'secret' });
      connection.receive({ type: 'conversation.create', requestId: 'r1', draft: true });
      connection.receive({ type: 'conversation.create', requestId: 'r2', draft: true });
      harness.store.seed('web-3', 'Started', true);
      await settle();

      other.receive({ type: 'conversation.discard', conversationId: 'web-1' });
      connection.receive({ type: 'conversation.discard', conversationId: 'web-1' });
      connection.receive({ type: 'conversation.discard', conversationId: 'web-3' });
      connection.receive({ type: 'conversation.discard', conversationId: 'web-unknown' });
      await settle();

      expect([...harness.store.conversations.keys()]).toEqual(['web-2', 'web-3']);
      expect(harness.uploads.removedDirectories).toEqual(['.arc-uploads/web-1']);
    });

    it('should leave the drafts of a closed connection to the sweep', async () => {
      connection.receive({ type: 'conversation.create', requestId: 'r1', draft: true });
      await settle();

      connection.close(1000, 'bye');
      const other = new FakeClientConnection('other');
      transport.connect(other);
      other.receive({ type: 'auth', token: 'secret' });
      other.receive({ type: 'conversation.discard', conversationId: 'web-1' });
      await settle();

      expect(await harness.store.exists('web-1')).toBe(true);
    });

    it('should answer prompts.history with the stored prompts, most recent first', async () => {
      await harness.promptHistory.append('older');
      await harness.promptHistory.append('latest');
      connection.sent.length = 0;

      connection.receive({ type: 'prompts.history', requestId: 'r1' });
      await settle();

      expect(connection.sent).toEqual([{ type: 'prompts.list', requestId: 'r1', prompts: ['latest', 'older'] }]);
    });

    it('should stream files.results for files.search and only changes the query on the same request id', async () => {
      connection.sent.length = 0;

      connection.receive({ type: 'files.search', requestId: 'r2', query: 'src' });
      connection.receive({ type: 'files.search', requestId: 'r2', query: 'srcx' });
      await settle();
      harness.fileSearch.sessions[0].emit([{ path: 'app/src/', kind: 'directory', matches: [0] }]);

      expect(harness.fileSearch.sessions).toHaveLength(1);
      expect(harness.fileSearch.sessions[0].queries).toEqual(['src', 'srcx']);
      expect(connection.sent.at(-1)).toEqual({
        type: 'files.results',
        requestId: 'r2',
        items: [{ path: 'app/src/', kind: 'directory', matches: [0] }],
        walking: true,
      });
    });

    it('should stop the file search on files.close and when the connection closes', async () => {
      connection.receive({ type: 'files.search', requestId: 'r2', query: '' });
      connection.receive({ type: 'files.close', requestId: 'r2' });
      connection.receive({ type: 'files.search', requestId: 'r3', query: '' });
      await settle();
      connection.simulateClose();

      expect(harness.fileSearch.sessions.map(session => session.stopped)).toEqual([true, true]);
    });

    it('should upload a file in chunks through upload.start, upload.chunk and upload.finish', async () => {
      harness.store.seed('web-1');
      connection.sent.length = 0;

      connection.receive({ type: 'upload.start', uploadId: 'u1', conversationId: 'web-1', name: 'a.txt', size: 2 });
      await settle();
      connection.receive({ type: 'upload.chunk', uploadId: 'u1', index: 0, dataBase64: Buffer.from('hi').toString('base64') });
      await settle();
      connection.receive({ type: 'upload.finish', uploadId: 'u1' });
      await settle();

      expect(connection.sent).toEqual([
        { type: 'upload.ready', uploadId: 'u1' },
        { type: 'upload.ack', uploadId: 'u1', index: 0 },
        { type: 'upload.done', uploadId: 'u1', attachment: { path: '.arc-uploads/web-1/a.txt', name: 'a.txt' } },
      ]);
    });

    it('should refuse upload.start for an unknown conversation', async () => {
      connection.sent.length = 0;

      connection.receive({ type: 'upload.start', uploadId: 'u1', conversationId: 'ghost', name: 'a.txt', size: 2 });
      await settle();

      expect(connection.sent).toMatchObject([{ type: 'error', message: 'Unknown conversation', conversationId: 'ghost' }]);
      expect(harness.uploads.writers).toHaveLength(0);
    });

    it('should discard the upload on upload.abort and when the connection closes', async () => {
      harness.store.seed('web-1');
      connection.receive({ type: 'upload.start', uploadId: 'u1', conversationId: 'web-1', name: 'a.txt', size: 2 });
      connection.receive({ type: 'upload.start', uploadId: 'u2', conversationId: 'web-1', name: 'b.txt', size: 2 });
      await settle();

      connection.receive({ type: 'upload.abort', uploadId: 'u1' });
      await settle();
      connection.simulateClose();
      await settle();

      expect(harness.uploads.writers.map(writer => writer.aborted)).toEqual([true, true]);
    });

    it('should send message.send attachments to the use case', async () => {
      harness.store.seed('web-1');
      harness.configuration.store.byConversation.set('web-1', configuredSettings());
      harness.uploads.files.set('.arc-uploads/web-1/a.png', 5);

      connection.receive({ type: 'message.send', conversationId: 'web-1', text: '', attachments: [{ path: '.arc-uploads/web-1/a.png', name: 'a.png' }] });
      await settle();

      expect(harness.agentTurn.turnRequests[0].attachments).toEqual([expect.objectContaining({ name: 'a.png', path: '/workspaces/.arc-uploads/web-1/a.png', contentType: 'image/png', size: 5 })]);
    });

    it('should answer conversation.history with the entries and the state', async () => {
      harness.store.seed('web-1');
      harness.events.publishState('web-1', 'running');
      connection.sent.length = 0;

      connection.receive({ type: 'conversation.history', conversationId: 'web-1' });
      await settle();

      expect(connection.sent).toContainEqual({
        type: 'conversation.history',
        conversationId: 'web-1',
        interrupted: [],
        entries: [],
        start: 0,
        state: 'running',
      });
    });

    it('should answer conversation.entries with the entries before the position asked for', async () => {
      harness.store.seed('web-1');
      for (const id of ['u1', 'r1', 'u2', 'r2']) {
        await harness.store.upsertEntry('web-1', id.startsWith('u')
          ? { id, at: '2026-01-01T00:00:00.000Z', type: 'user_message', text: id }
          : { id, at: '2026-01-01T00:00:00.000Z', type: 'interim', text: id });
      }

      connection.receive({ type: 'conversation.entries', conversationId: 'web-1', before: 2 });
      await settle();

      expect(connection.sent).toContainEqual({
        type: 'conversation.entries',
        conversationId: 'web-1',
        entries: [expect.objectContaining({ id: 'u1' }), expect.objectContaining({ id: 'r1' })],
        start: 0,
      });
    });

    it('should include the response being written in conversation.history', async () => {
      harness.store.seed('web-1');
      harness.events.publishDraft('web-1', 'Working on');
      connection.sent.length = 0;

      connection.receive({ type: 'conversation.history', conversationId: 'web-1' });
      await settle();

      expect(connection.sent).toContainEqual(expect.objectContaining({ type: 'conversation.history', draft: 'Working on' }));
    });

    it('should start a turn for message.send without waiting for it', async () => {
      harness.store.seed('web-1');
      harness.configuration.store.byConversation.set('web-1', configuredSettings());

      connection.receive({ type: 'message.send', conversationId: 'web-1', text: 'hello' });
      await settle();

      expect(harness.agentTurn.turnRequests).toHaveLength(1);
      expect(connection.sent).toContainEqual(expect.objectContaining({ type: 'conversation.entry' }));
    });

    it('should cancel a turn', async () => {
      harness.store.seed('web-1');
      harness.agentTurn.cancelResult = false;

      connection.receive({ type: 'turn.cancel', conversationId: 'web-1' });
      await settle();

      expect(connection.sent).toContainEqual(expect.objectContaining({ type: 'conversation.entry' }));
    });

    it('should list the agents, then the models and efforts of an agent', async () => {
      connection.receive({ type: 'agents.list' });
      connection.receive({ type: 'models.list', agentId: 'codex' });
      connection.receive({ type: 'efforts.list', agentId: 'codex', modelId: 'gpt' });
      await settle();

      expect(sent()).toEqual([
        { type: 'agents.list', agents: [{ id: 'codex', name: 'Codex' }] },
        { type: 'models.list', agentId: 'codex', models: [{ id: 'gpt', name: 'GPT', description: 'Fast' }] },
        { type: 'efforts.list', agentId: 'codex', modelId: 'gpt', efforts: [{ id: 'high', name: 'High' }] },
      ]);
    });

    it('should answer the models and efforts of an unknown agent with an error', async () => {
      connection.receive({ type: 'models.list', agentId: 'ghost' });
      connection.receive({ type: 'efforts.list', agentId: 'ghost', modelId: 'gpt' });
      await settle();

      expect(sent()).toMatchObject([{ type: 'error', message: 'Unknown agent' }, { type: 'error', message: 'Unknown agent' }]);
    });

    it('should answer profiles.get to the requester with the conversation profiles', async () => {
      harness.store.seed('web-1');

      connection.receive({ type: 'profiles.get', conversationId: 'web-1' });
      await settle();

      expect(sent()).toEqual([{ type: 'profiles', conversationId: 'web-1', configured: false, profiles: expect.any(Array), customized: false }]);
    });

    it('should save profiles and let every connection know', async () => {
      harness.store.seed('web-1');

      connection.receive({ type: 'profiles.set', conversationId: 'web-1', agentId: 'codex', modelId: 'gpt' });
      await settle();

      expect(harness.configuration.configureCalls).toHaveLength(1);
      expect(sent()).toEqual([{ type: 'profiles', conversationId: 'web-1', configured: true, profiles: expect.any(Array), customized: false }]);
    });

    it('should answer an invalid profiles.set with an error', async () => {
      harness.store.seed('web-1');
      harness.configuration.configureResult = { ok: false, error: 'Unknown agent' };

      connection.receive({ type: 'profiles.set', conversationId: 'web-1', agentId: 'ghost' });
      await settle();

      expect(sent()).toMatchObject([{ type: 'error', message: 'Unknown agent', conversationId: 'web-1' }]);
    });

    describe('squads', () => {
      const squad: SquadView = {
        id: 's1',
        name: 'Backend team',
        isDefault: true,
        profiles: [{ role: 'CEO', roleName: 'CEO', profile: buildStubProfile('codex', { agentName: 'Codex' }), agentAvailable: true }],
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      };
      const event = {
        type: 'squads',
        squads: [{ ...squad, profiles: [{ role: 'CEO', roleName: 'CEO', agent: { id: 'codex', name: 'Codex', available: true } }] }],
      };

      it('should answer squads.list to the requester', async () => {
        harness.configuration.squads = [squad];

        connection.receive({ type: 'squads.list' });
        await settle();

        expect(sent()).toEqual([event]);
        expect(harness.observer.sent).toEqual([]);
      });

      it('should save a squad and let every connection know, or answer the refusal to the requester', async () => {
        harness.configuration.squads = [{ ...squad, description: 'APIs' }];

        connection.receive({ type: 'squads.save', name: 'Backend team', isDefault: true, profiles: { CEO: { agentId: 'codex' } } });
        await settle();

        expect(harness.configuration.savedSquads).toEqual([{ name: 'Backend team', isDefault: true, profiles: { CEO: { agentId: 'codex' } } }]);
        expect(harness.observer.sent).toEqual([{ type: 'squads', squads: [{ ...event.squads[0], description: 'APIs' }] }]);

        harness.configuration.saveSquadResult = { ok: false, error: 'Another squad is named "Backend team"' };
        connection.receive({ type: 'squads.save', name: 'Backend team', isDefault: false, profiles: {} });
        await settle();

        expect(sent().at(-1)).toMatchObject({ type: 'error', message: 'Another squad is named "Backend team"' });
        expect(harness.observer.sent).toHaveLength(1);
      });

      it('should delete a squad and let every connection know, or answer an unknown one with an error', async () => {
        harness.configuration.squads = [squad];

        connection.receive({ type: 'squads.delete', id: 's1' });
        await settle();
        connection.receive({ type: 'squads.delete', id: 's1' });
        await settle();

        expect(harness.observer.sent).toEqual([{ type: 'squads', squads: [] }]);
        expect(sent().at(-1)).toMatchObject({ type: 'error', message: 'Unknown squad' });
      });

      it('should apply a squad to a conversation and let every connection see its profiles', async () => {
        harness.store.seed('web-1');
        harness.configuration.squads = [squad];

        connection.receive({ type: 'squads.apply', conversationId: 'web-1', squadId: 's1' });
        await settle();

        expect(harness.configuration.appliedSquads).toEqual([{ conversationId: 'web-1', squadId: 's1' }]);
        expect(harness.observer.sent).toEqual([
          {
            type: 'profiles',
            conversationId: 'web-1',
            configured: true,
            profiles: expect.any(Array),
            appliedSquad: { id: 's1', name: 'Backend team' },
            customized: false,
          },
        ]);
      });

      it('should answer applying an unknown squad with an error of the conversation', async () => {
        harness.store.seed('web-1');

        connection.receive({ type: 'squads.apply', conversationId: 'web-1', squadId: 'ghost' });
        await settle();

        expect(sent()).toMatchObject([{ type: 'error', message: 'Unknown squad', conversationId: 'web-1' }]);
        expect(harness.observer.sent).toEqual([]);
      });
    });

    it('should answer a question by option or by text', async () => {
      harness.store.seed('web-1');
      const entries = new ConversationEntryService();
      const asker = { role: 'CEO', roleName: 'CEO', projectName: null };
      const q1 = entries.question({ asker, question: { text: 'First?', options: ['a', 'b'] }, number: 1, total: 2, waitingAskers: 0 });
      const q2 = entries.question({ asker, question: { text: 'Second?', options: [] }, number: 2, total: 2, waitingAskers: 0 });
      const answered = { question: { text: 'First?', options: ['a', 'b'] }, number: 1, answer: 'b', optionNumber: 2 };
      harness.questions.submission = { kind: 'answered', asker, answered };

      await harness.events.publishEntry('web-1', q1);
      connection.receive({ type: 'question.answer', conversationId: 'web-1', questionId: q1.id, answer: { kind: 'option', optionIndex: 2 } });
      await settle();

      await harness.events.publishEntry('web-1', q2);
      connection.receive({ type: 'question.answer', conversationId: 'web-1', questionId: q2.id, answer: { kind: 'text', text: 'my own' } });
      await settle();

      expect(harness.questions.answers.map(entry => entry.answer)).toEqual([{ kind: 'option', optionIndex: 2 }, { kind: 'text', text: 'my own' }]);
    });

    it('should resume interrupted work', async () => {
      harness.store.seed('web-1');
      harness.agentTurn.interruptedWork = [{ id: 'w', role: 'DEVELOPER', roleName: 'Developer', projectName: null, summary: 'Build' }];

      connection.receive({ type: 'work.resume', conversationId: 'web-1', workId: 'w' });

      await rs.waitFor(() => expect(harness.agentTurn.resumedWorkIds).toEqual(['w']));
    });

    it('should retry the failed turn now, or end the retries, when one is waiting', async () => {
      harness.store.seed('web-1');
      harness.turnRetry.pending = true;

      connection.receive({ type: 'retry.now', conversationId: 'web-1' });
      connection.receive({ type: 'retry.stop', conversationId: 'web-1' });
      await settle();

      expect(harness.turnRetry.retries).toEqual([{ conversationId: 'web-1' }]);
      expect(harness.turnRetry.stops).toEqual(['web-1']);
      expect(sent()).toEqual([]);
    });

    it.each(['retry.now', 'retry.stop'] as const)('should reject %s when no retry is waiting', async (type) => {
      harness.store.seed('web-1');

      connection.receive({ type, conversationId: 'web-1' });
      await settle();

      expect(sent()).toMatchObject([{ type: 'error', message: 'There is no retry waiting', conversationId: 'web-1' }]);
    });

    it('should reject an answer with question.rejected when its question is not open', async () => {
      harness.store.seed('web-1');

      connection.receive({ type: 'question.answer', conversationId: 'web-1', questionId: 'q1', answer: { kind: 'option', optionIndex: 1 } });
      await settle();

      expect(sent()).toMatchObject([{ type: 'question.rejected', conversationId: 'web-1', questionId: 'q1', message: 'This question was already answered' }]);
    });

    it('should log the command and its rejection under the conversation, without what the user wrote', async () => {
      harness.store.seed('web-1');
      const logged: (readonly [string, string | undefined])[] = [];
      const record = (message: unknown) => {
        logged.push([String(message), logContext.current()]);
      };
      const log = rs.spyOn(Logger.prototype, 'log').mockImplementation(record);
      const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(record);

      connection.receive({ type: 'question.answer', conversationId: 'web-1', questionId: 'q1', answer: { kind: 'text', text: 'private words' } });
      await settle();
      log.mockRestore();
      warn.mockRestore();

      expect(logged).toEqual([
        ['[Command] question.answer', 'web-1'],
        ['[Command Rejected] This question was already answered', 'web-1'],
      ]);
    });

    it('should answer a command for an unknown conversation with an error', async () => {
      connection.receive({ type: 'message.send', conversationId: 'web-missing', text: 'hi' });
      await settle();

      expect(sent()).toMatchObject([{ type: 'error', message: 'Unknown conversation', conversationId: 'web-missing' }]);
      expect(harness.agentTurn.turnRequests).toHaveLength(0);
    });

    it('should ignore a repeated auth command', async () => {
      connection.receive({ type: 'auth', token: 'secret' });
      await settle();

      expect(sent()).toEqual([]);
    });

    it('should report a failing command without closing the connection', async () => {
      rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      rs.spyOn(harness.store, 'list').mockRejectedValue(new Error('disk gone'));
      connection.receive({ type: 'conversation.list' });
      await settle();

      expect(sent()).toMatchObject([{ type: 'error', message: 'The command failed' }]);
      expect(connection.closedWith).toBeUndefined();
    });

    it('should describe a command that fails with a non-Error value', async () => {
      const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      rs.spyOn(harness.store, 'list').mockRejectedValue('plain');
      connection.receive({ type: 'conversation.list' });
      await settle();

      expect(error).toHaveBeenCalledWith(expect.stringContaining('plain'));
    });
  });

  it('should stop listening for connections on module destroy', () => {
    handler.onModuleDestroy();

    expect(transport.listenerCount).toBe(0);
  });
});
