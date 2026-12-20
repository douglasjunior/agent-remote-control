import { type TestingModule } from '@nestjs/testing';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, rs } from '@rstest/core';
import type { ChatInputCommandInteraction, Message } from 'discord.js';
import { Events } from 'discord.js';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataSource } from 'typeorm';

import { AppModule } from '../src/app.module.js';
import { type AgentProviderInfo, IAgentPortFactory } from '../src/modules/agent/ports/agent-port-factory.port.js';
import {
  type AgentActivity,
  type AgentEffortState,
  type AgentMcpServer,
  type AgentModelState,
  type AgentSessionOptions,
  type AgentUpdate,
  type AgentUsage,
  type IAgentPort,
  PromptCancelledError,
} from '../src/modules/agent/ports/agent.port.js';
import { DiscordInteractionHandler } from '../src/modules/discord/handlers/discord-interaction.handler.js';
import { DiscordMessageHandler } from '../src/modules/discord/handlers/discord-message.handler.js';
import { DiscordClientService } from '../src/modules/discord/services/discord-client.service.js';
import { ISessionStorePort } from '../src/modules/orchestrator/ports/session-store.port.js';

import { createTestingModule } from './testing-module.js';


const FOOTER = '-# 🤖 CEO (agy) · 🧠 Fast Model · ⚡ default · 🪙 150 tokens';

const AGENTS: readonly AgentProviderInfo[] = [
  { agentId: 'agy', displayName: 'Antigravity' },
  { agentId: 'claude', displayName: 'Claude Code' },
];

function agentFactory(create: (agentId: string) => Partial<IAgentPort> | undefined): IAgentPortFactory {
  return {
    defaultAgentId: 'agy',
    listAgents: () => AGENTS,
    listAvailableAgents: () => AGENTS,
    isAgentAvailable: () => true,
    create: agentId => create(agentId) as IAgentPort,
  };
}

class E2EAgentFake implements Partial<IAgentPort> {
  agentName = 'agy';
  lastAgentMessage = 'Implementation completed successfully.';
  currentSessionId?: string;
  readonly sessionCwds: string[] = [];
  readonly prompts: string[] = [];
  /** The agent tools server of the last session it created. */
  toolsServer?: AgentMcpServer;

  async connect(): Promise<void> {
    return undefined;
  }

  async createSession(cwd: string, options?: AgentSessionOptions): Promise<void> {
    this.sessionCwds.push(cwd);
    this.toolsServer = options?.mcpServers?.[0];
    this.currentSessionId = 'e2e-session-123';
  }

  async loadSession(): Promise<boolean> {
    return false;
  }

  async getLastRoundUsage(): Promise<AgentUsage> {
    return {
      totalTokens: 150,
      inputTokens: 100,
      outputTokens: 50,
    };
  }

  async* prompt(text: string): AsyncGenerator<AgentUpdate> {
    this.prompts.push(text);
    yield { kind: 'text', text: 'Implementation completed successfully.' };
  }

  onActivity(listener: (activity: AgentActivity) => void): () => void {
    listener({
      kind: 'thought',
      id: 'thought-e2e-1',
      text: 'Analyzing user request in Discord thread...',
    });
    listener({
      kind: 'tool',
      toolCallId: 'tool-call-1',
      title: 'git status',
      status: 'in_progress',
    });
    listener({
      kind: 'tool',
      toolCallId: 'tool-call-1',
      title: 'git status',
      status: 'completed',
    });
    return () => undefined;
  }

  async cancel(): Promise<void> {
    return undefined;
  }

  async closeSession(): Promise<void> {
    return undefined;
  }

  async disconnect(): Promise<void> {
    return undefined;
  }

  getAvailableModels(): AgentModelState | null {
    return null;
  }

  async getAvailableEffortsForModel(_modelId: string): Promise<AgentEffortState | null> {
    return null;
  }

  async setConfig(): Promise<void> {
    return undefined;
  }
}

/** A tool the agent calls over MCP during a prompt, by name with its arguments. */
type ToolCall = readonly [name: string, args: Record<string, unknown>];

/** Each prompt answers with the next response, after making its tool calls over MCP as an agent CLI does. */
class ScriptedAgentFake extends E2EAgentFake {
  readonly toolResults: { readonly name: string; readonly text: string; readonly isError: boolean }[] = [];

  constructor(private readonly responses: (string | { readonly calls: readonly ToolCall[]; readonly text: string })[]) {
    super();
  }

  override async* prompt(text: string): AsyncGenerator<AgentUpdate> {
    this.prompts.push(text);
    const next = this.responses.shift();
    const response = typeof next === 'string' ? { calls: [], text: next } : next;
    for (const [name, args] of response?.calls ?? []) {
      this.toolResults.push({ name, ...await this.callTool(name, args) });
    }
    this.lastAgentMessage = response?.text ?? '';
    yield { kind: 'text', text: this.lastAgentMessage };
  }

  private async callTool(name: string, args: Record<string, unknown>): Promise<{ text: string; isError: boolean }> {
    const response = await fetch(this.toolsServer!.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', ...this.toolsServer!.headers },
      body: JSON.stringify({ jsonrpc: '2.0', id: this.toolResults.length + 1, method: 'tools/call', params: { name, arguments: args } }),
    });
    const { result } = await response.json() as { result: { content: { text: string }[]; isError: boolean } };
    return { text: result.content[0]!.text, isError: result.isError };
  }
}

class BlockingAgentFake extends E2EAgentFake {
  private rejectPrompt: ((error: Error) => void) | null = null;
  readonly promptStarted: Promise<void>;
  private markStarted: () => void = () => undefined;

  constructor() {
    super();
    this.promptStarted = new Promise((resolve) => {
      this.markStarted = resolve;
    });
  }

  override async* prompt(text: string): AsyncGenerator<AgentUpdate> {
    this.prompts.push(text);
    this.lastAgentMessage = '';
    await new Promise<void>((_resolve, reject) => {
      this.rejectPrompt = reject;
      this.markStarted();
    });
    yield { kind: 'text', text: '' };
  }

  override async cancel(): Promise<void> {
    this.rejectPrompt?.(new PromptCancelledError());
  }
}

class SelectableAgentFake extends E2EAgentFake {
  override lastAgentMessage = 'Built it.';

  constructor(agentId = 'agy') {
    super();
    this.agentName = agentId;
  }

  override getAvailableModels(): AgentModelState {
    return {
      availableModels: [
        { modelId: 'one', name: 'one', displayName: 'Model One' },
        { modelId: 'two', name: 'two', displayName: 'Model Two' },
      ],
      currentModelId: 'one',
    };
  }

  override async getAvailableEffortsForModel(modelId: string): Promise<AgentEffortState | null> {
    if (modelId !== 'two') {
      return null;
    }
    return {
      availableEfforts: [
        { effortId: 'low', name: 'Low' },
        { effortId: 'high', name: 'High' },
      ],
      currentEffortId: 'low',
    };
  }
}

/** The CEO profile of the conversation as the settings store keeps it. */
async function storedCeoProfile(moduleFixture: TestingModule, conversationId: string): Promise<Record<string, unknown> | undefined> {
  const rows = await moduleFixture.get(DataSource).query(
    'SELECT "agent_id" AS "agentId", "agent_name" AS "agentName", "model_id" AS "modelId", "model_name" AS "modelName", '
    + '"effort_id" AS "effortId", "effort_name" AS "effortName" FROM "agent_profile" WHERE "conversation_id" = ? AND "role" = \'CEO\'',
    [conversationId],
  );
  return rows[0];
}

/** Written as an earlier version kept it, so the server imports it into the database as it starts. */
function seedAgentSettings(dataDir: string, conversationId = 'channel-e2e-111:thread-e2e-999'): void {
  const existing = existsSync(join(dataDir, 'agent-settings.json'))
    ? JSON.parse(readFileSync(join(dataDir, 'agent-settings.json'), 'utf-8'))
    : {};
  existing[conversationId] = {
    agentId: 'agy',
    agentName: 'Antigravity',
    modelId: 'fast',
    modelName: 'Fast Model',
    effortId: null,
    effortName: null,
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  writeFileSync(
    join(dataDir, 'agent-settings.json'),
    JSON.stringify(existing, null, 2),
  );
}

function buildThread(id: string, parentId: string, sent: string[]) {
  return {
    id,
    parentId,
    ownerId: 'bot-e2e-id',
    isDMBased: rs.fn().mockReturnValue(false),
    isThread: rs.fn().mockReturnValue(true),
    send: rs.fn().mockImplementation(async (content: string) => {
      sent.push(content);
      return { edit: rs.fn().mockResolvedValue(undefined) };
    }),
  };
}

function threadReply(thread: ReturnType<typeof buildThread>, content: string): Message {
  return {
    author: { bot: false, id: 'discord-user-777' },
    channelId: thread.id,
    cleanContent: content,
    content,
    mentions: { has: rs.fn().mockReturnValue(false) },
    channel: thread,
  } as unknown as Message;
}

describe('Discord Bot Driving Adapter (e2e)', () => {
  let workspaceDir: string;
  let dataDir: string;
  const originalWorkspaceDir = process.env.WORKSPACE_DIR;
  const originalDataDir = process.env.DATA_DIR;

  beforeEach(() => {
    dataDir = mkdtempSync(join(tmpdir(), 'arc-e2e-data-'));
    process.env.DATA_DIR = dataDir;
  });

  afterEach(() => {
    if (originalDataDir === undefined) {
      delete process.env.DATA_DIR;
    } else {
      process.env.DATA_DIR = originalDataDir;
    }
    rmSync(dataDir, { recursive: true, force: true });
  });

  beforeAll(() => {
    workspaceDir = mkdtempSync(join(tmpdir(), 'arc-e2e-workspaces-'));
    process.env.WORKSPACE_DIR = workspaceDir;
  });

  afterAll(() => {
    if (originalWorkspaceDir === undefined) {
      delete process.env.WORKSPACE_DIR;
    } else {
      process.env.WORKSPACE_DIR = originalWorkspaceDir;
    }
    rmSync(workspaceDir, { recursive: true, force: true });
  });

  it('should process user message, emit activities, and post final response to thread', async () => {
    seedAgentSettings(dataDir);
    const fakeAgent = new E2EAgentFake();

    const moduleFixture: TestingModule = await createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(IAgentPortFactory)
      .useValue(agentFactory(() => fakeAgent))
      .compile();

    const app = moduleFixture.createNestApplication();
    await app.listen(0, '127.0.0.1');

    const discordClientService =
      moduleFixture.get<DiscordClientService>(DiscordClientService);
    const messageHandler = moduleFixture.get<DiscordMessageHandler>(
      DiscordMessageHandler,
    );
    const sessionStore =
      moduleFixture.get<ISessionStorePort>(ISessionStorePort);

    const client = discordClientService.getClient();
    const botUser = { id: 'bot-e2e-id', username: 'RemoteControlBot' };
    (client as any).user = botUser;

    const editMock = rs.fn().mockResolvedValue(undefined);
    const progressMessage = {
      edit: editMock,
    };
    const threadMessages: string[] = [];
    const mockThread = {
      id: 'thread-e2e-999',
      parentId: 'channel-e2e-111',
      send: rs.fn().mockImplementation(async (content: string) => {
        threadMessages.push(content);
        return progressMessage;
      }),
    };

    const startThreadMock = rs.fn().mockResolvedValue(mockThread);
    const incomingMessage = {
      author: { bot: false, id: 'discord-user-777' },
      channelId: 'channel-e2e-111',
      cleanContent: 'Please implement git ability in CEO persona',
      content: '<@!bot-e2e-id> Please implement git ability in CEO persona',
      mentions: {
        has: rs
          .fn()
          .mockImplementation((user: any) => user?.id === 'bot-e2e-id'),
      },
      channel: {
        isDMBased: rs.fn().mockReturnValue(false),
        isThread: rs.fn().mockReturnValue(false),
      },
      startThread: startThreadMock,
    } as unknown as Message;

    await messageHandler.handleMessage(incomingMessage);

    expect(startThreadMock).toHaveBeenCalledWith({
      name: 'Please implement git ability in CEO persona',
      autoArchiveDuration: 60,
    });

    expect(threadMessages).toContain('⏳ *Starting...*');
    expect(threadMessages).toContain(`Implementation completed successfully.\n${FOOTER}`);

    expect(editMock).toHaveBeenCalled();

    const storedSession = await sessionStore.findSession(
      'channel-e2e-111:thread-e2e-999',
    );
    expect(storedSession).not.toBeNull();
    expect(storedSession?.agentSessions).toEqual([{ role: 'CEO', agentId: 'agy', sessionId: 'e2e-session-123', projectName: null, artifactId: null, cwd: expect.any(String), promptHash: expect.stringMatching(/^[0-9a-f]{16}$/) }]);
    expect(await app.get(DataSource).query('SELECT "session_id" FROM "agent_session" WHERE "conversation_id" = ?', ['channel-e2e-111:thread-e2e-999']))
      .toEqual([{ session_id: 'e2e-session-123' }]);

    await app.close();
  });

  it('should cancel a turn in progress through the /cancel slash command', async () => {
    seedAgentSettings(dataDir, 'channel-main:thread-sub');
    const fakeAgent = new BlockingAgentFake();
    const cancelSpy = rs.spyOn(fakeAgent, 'cancel');

    const moduleFixture: TestingModule = await createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(IAgentPortFactory)
      .useValue(agentFactory(() => fakeAgent))
      .compile();

    const app = moduleFixture.createNestApplication();
    await app.listen(0, '127.0.0.1');

    const discordClientService =
      moduleFixture.get<DiscordClientService>(DiscordClientService);
    const messageHandler = moduleFixture.get<DiscordMessageHandler>(
      DiscordMessageHandler,
    );
    const client = discordClientService.getClient();
    (client as any).user = { id: 'bot-e2e-id' };

    const threadMessages: string[] = [];
    const thread = {
      id: 'thread-sub',
      parentId: 'channel-main',
      ownerId: 'bot-e2e-id',
      isDMBased: rs.fn().mockReturnValue(false),
      isThread: rs.fn().mockReturnValue(true),
      send: rs.fn().mockImplementation(async (content: string) => {
        threadMessages.push(content);
        return { edit: rs.fn().mockResolvedValue(undefined) };
      }),
    };
    const incomingMessage = {
      author: { bot: false, id: 'discord-user-777' },
      channelId: 'thread-sub',
      cleanContent: 'Long task',
      content: 'Long task',
      mentions: { has: rs.fn().mockReturnValue(false) },
      channel: thread,
    } as unknown as Message;

    const handling = messageHandler.handleMessage(incomingMessage);
    await fakeAgent.promptStarted;

    const replyMock = rs.fn().mockResolvedValue(undefined);
    const interaction = {
      isChatInputCommand: rs.fn().mockReturnValue(true),
      commandName: 'cancel',
      channelId: 'thread-sub',
      inGuild: rs.fn().mockReturnValue(true),
      channel: {
        id: 'thread-sub',
        isDMBased: rs.fn().mockReturnValue(false),
        isThread: rs.fn().mockReturnValue(true),
        parentId: 'channel-main',
      },
      deferred: false,
      replied: false,
      reply: replyMock,
      followUp: rs.fn().mockResolvedValue(undefined),
    } as unknown as ChatInputCommandInteraction;

    client.emit(Events.InteractionCreate, interaction);
    await handling;

    expect(cancelSpy).toHaveBeenCalled();
    await rs.waitFor(() => {
      expect(replyMock).toHaveBeenCalledWith({
        content:
          '🛑 **Cancellation requested.** The active turn will be stopped.',
        ephemeral: true,
      });
    });
    expect(threadMessages).toContain(`⚠️ **Turn cancelled by the user.**\n${FOOTER}`);

    await app.close();
  });

  it('should run a task of the board through the Developer inside its project and report the final summary', async () => {
    seedAgentSettings(dataDir, 'channel-delegation:thread-delegation');
    mkdirSync(join(workspaceDir, 'my-app'), { recursive: true });
    const ceo = new ScriptedAgentFake([
      {
        calls: [
          ['skill_read', { names: ['artifact-board'] }],
          ['artifact_create', { type: 'feature', title: 'Auth', projects: ['my-app'] }],
          ['artifact_create', { type: 'task', title: 'Login screen', parent: 'F-1', project: 'my-app', business_refinement: 'skipped', design_refinement: 'skipped', technical_refinement: 'skipped', sections: [{ name: 'overview', content: 'Add login to my-app.' }] }],
          ['artifact_update', { id: 'T-1', status: 'in_progress' }],
        ],
        text: 'On it.\n<delegate role="DEVELOPER" summary="Doing the work" artifact="T-1">\nImplement T-1.\n</delegate>',
      },
      { calls: [['artifact_update', { id: 'T-1', status: 'done' }]], text: 'Login delivered.' },
    ]);
    const developer = new ScriptedAgentFake([{ calls: [['artifact_update', { id: 'T-1', branch: 'feat/t-1-login' }]], text: 'Login screen implemented.' }]);
    const agents = [ceo, developer];

    const moduleFixture: TestingModule = await createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(IAgentPortFactory)
      .useValue(agentFactory(() => agents.shift()))
      .compile();

    const app = moduleFixture.createNestApplication();
    await app.listen(0, '127.0.0.1');

    const discordClientService =
      moduleFixture.get<DiscordClientService>(DiscordClientService);
    const messageHandler = moduleFixture.get<DiscordMessageHandler>(
      DiscordMessageHandler,
    );
    (discordClientService.getClient() as any).user = { id: 'bot-e2e-id' };

    const threadMessages: string[] = [];
    const mockThread = {
      id: 'thread-delegation',
      parentId: 'channel-delegation',
      send: rs.fn().mockImplementation(async (content: string) => {
        threadMessages.push(content);
        return { edit: rs.fn().mockResolvedValue(undefined) };
      }),
    };
    const incomingMessage = {
      author: { bot: false, id: 'discord-user-777' },
      channelId: 'channel-delegation',
      cleanContent: 'Add login to my-app',
      content: '<@bot-e2e-id> Add login to my-app',
      mentions: {
        has: rs.fn().mockImplementation((user: any) => user?.id === 'bot-e2e-id'),
      },
      channel: { isDMBased: rs.fn().mockReturnValue(false), isThread: rs.fn().mockReturnValue(false) },
      startThread: rs.fn().mockResolvedValue(mockThread),
    } as unknown as Message;

    await messageHandler.handleMessage(incomingMessage);

    expect(ceo.sessionCwds).toEqual([workspaceDir]);
    expect(ceo.prompts[0]).toContain('[ORCHESTRATOR_INSTRUCTIONS]');
    expect(ceo.prompts[0]).toMatch(/\[SKILLS\][\s\S]*- artifact-board: [\s\S]*- skill-authoring: [\s\S]*\[\/SKILLS\]/);
    expect(ceo.prompts[0]).not.toContain('- api-testing:');
    expect(ceo.toolResults.map(({ name, text, isError }) => [name, text.split('\n')[0], isError])).toEqual([
      ['skill_read', '# Skill: artifact-board', false],
      ['artifact_create', 'Created feature F-1 "Auth" in project my-app, status backlog.', false],
      ['artifact_create', 'Created task T-1 "Login screen" in project my-app, status ready.', false],
      ['artifact_update', 'Updated T-1; its status is in_progress.', false],
      ['artifact_update', 'Updated T-1; its status is done.', false],
    ]);
    expect(existsSync(join(workspaceDir, 'AGENTS.md'))).toBe(false);
    expect(developer.sessionCwds).toEqual([join(workspaceDir, 'my-app')]);
    expect(developer.prompts[0]).toContain('Developer Agent');
    expect(developer.prompts[0]).toContain('[DELEGATED_ARTIFACT]\nYou hold T-1 while you work on it.\n\n# T-1 · Login screen');
    expect(developer.prompts[0]).toContain('Implement T-1.');
    expect(developer.prompts[0]).not.toContain('On it.');
    expect(developer.toolResults).toEqual([{ name: 'artifact_update', text: 'Updated T-1; its status is in_progress.', isError: false }]);
    expect(ceo.prompts[1]).toMatch(/^<agent_result role="DEVELOPER" project="my-app" artifact="T-1" artifact_status="in_progress" agent="agy" model="Fast Model" effort="default">\nLogin screen implemented.\n<\/agent_result>/);
    expect(threadMessages.indexOf('On it.')).toBeLessThan(
      threadMessages.findIndex(content => content.startsWith('🔀 **Task delegated**')),
    );
    expect(threadMessages).toContain(
      '🔀 **Task delegated** to agent **Developer Agent** (`DEVELOPER`) in project `my-app` on `T-1` — it is working on it now.',
    );
    expect(threadMessages).toContain('↩️ **Developer Agent finished** in project `my-app` on `T-1` — the CEO is reviewing the result.');
    expect(threadMessages).toContain(`Login delivered.\n${FOOTER}`);
    expect(await app.get(DataSource).query(
      'SELECT "id", "status", "branch", "assignee_role", "project_name" FROM "artifact" WHERE "conversation_id" = ? ORDER BY "position"',
      ['channel-delegation:thread-delegation'],
    )).toEqual([
      { id: 'F-1', status: 'done', branch: null, assignee_role: null, project_name: null },
      { id: 'T-1', status: 'done', branch: 'feat/t-1-login', assignee_role: null, project_name: 'my-app' },
    ]);

    await app.close();
  });

  it('should ask for agent, model and effort on the first message and then run the pending prompt', async () => {
    const agents: SelectableAgentFake[] = [];
    const moduleFixture: TestingModule = await createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(IAgentPortFactory)
      .useValue(agentFactory((agentId) => {
        const agent = new SelectableAgentFake(agentId);
        agents.push(agent);
        return agent;
      }))
      .compile();
    const app = moduleFixture.createNestApplication();
    await app.listen(0, '127.0.0.1');

    const messageHandler = moduleFixture.get<DiscordMessageHandler>(DiscordMessageHandler);
    (moduleFixture.get<DiscordClientService>(DiscordClientService).getClient() as any).user = {
      id: 'bot-e2e-id',
    };

    const sent: string[] = [];
    const thread = buildThread('thread-select', 'channel-select', sent);
    await messageHandler.handleMessage({
      author: { bot: false, id: 'discord-user-777' },
      channelId: 'channel-select',
      cleanContent: 'Build it',
      content: '<@bot-e2e-id> Build it',
      mentions: { has: rs.fn().mockImplementation((user: any) => user?.id === 'bot-e2e-id') },
      channel: { isDMBased: rs.fn().mockReturnValue(false), isThread: rs.fn().mockReturnValue(false) },
      startThread: rs.fn().mockResolvedValue(thread),
    } as unknown as Message);

    expect(sent.at(-1)).toBe(
      '🤖 **Choose the agent** by replying with the option number:\n**1.** Antigravity\n**2.** Claude Code',
    );

    await messageHandler.handleMessage(threadReply(thread, 'abc'));
    expect(sent.at(-1)).toMatch(/^⚠️ Invalid option\. Reply only with a number from 1 to 2\./);

    await messageHandler.handleMessage(threadReply(thread, '2'));
    expect(sent.at(-1)).toBe(
      '🧠 **Choose the Claude Code model** by replying with the option number:\n**1.** Model One\n**2.** Model Two',
    );

    await messageHandler.handleMessage(threadReply(thread, '2'));
    expect(sent.at(-1)).toBe(
      '⚡ **Choose the effort for Model Two** by replying with the option number:\n**1.** Low\n**2.** High',
    );

    await messageHandler.handleMessage(threadReply(thread, '1'));

    expect(sent).toContain('✅ **Settings saved for all profiles**: 🤖 Claude Code · 🧠 Model Two · ⚡ Low');
    expect(await storedCeoProfile(moduleFixture, 'channel-select:thread-select')).toMatchObject({
      agentId: 'claude',
      agentName: 'Claude Code',
      modelId: 'two',
      modelName: 'Model Two',
      effortId: 'low',
      effortName: 'Low',
    });

    const newThreadSent: string[] = [];
    const newThread = buildThread('thread-new-auto', 'channel-select', newThreadSent);
    await messageHandler.handleMessage({
      author: { bot: false, id: 'discord-user-777' },
      channelId: 'channel-select',
      cleanContent: 'Next task in new thread',
      content: '<@bot-e2e-id> Next task in new thread',
      mentions: { has: rs.fn().mockImplementation((user: any) => user?.id === 'bot-e2e-id') },
      channel: { isDMBased: rs.fn().mockReturnValue(false), isThread: rs.fn().mockReturnValue(false) },
      startThread: rs.fn().mockResolvedValue(newThread),
    } as unknown as Message);

    expect(newThreadSent.some(msg => msg.includes('Choose the agent'))).toBe(false);
    expect(newThreadSent.at(-1)).toBe('Built it.\n-# 🤖 CEO (claude) · 🧠 Model Two · ⚡ Low · 🪙 150 tokens');

    await app.close();
  });

  it('should reopen the model selection through the /model slash command', async () => {
    seedAgentSettings(dataDir, 'channel-model:thread-model');
    const moduleFixture: TestingModule = await createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(IAgentPortFactory)
      .useValue(agentFactory(agentId => new SelectableAgentFake(agentId)))
      .compile();
    const app = moduleFixture.createNestApplication();
    await app.listen(0, '127.0.0.1');

    const interactionHandler = moduleFixture.get<DiscordInteractionHandler>(DiscordInteractionHandler);
    const messageHandler = moduleFixture.get<DiscordMessageHandler>(DiscordMessageHandler);
    (moduleFixture.get<DiscordClientService>(DiscordClientService).getClient() as any).user = {
      id: 'bot-e2e-id',
    };

    const editReply = rs.fn().mockResolvedValue(undefined);
    const interaction = {
      isChatInputCommand: rs.fn().mockReturnValue(true),
      commandName: 'model',
      channelId: 'thread-model',
      inGuild: rs.fn().mockReturnValue(true),
      channel: { id: 'thread-model', isDMBased: rs.fn().mockReturnValue(false), isThread: rs.fn().mockReturnValue(true), parentId: 'channel-model' },
      user: { username: 'alice', id: 'discord-user-777' },
      deferred: false,
      replied: false,
      deferReply: rs.fn(async () => {
        interaction.deferred = true;
      }),
      editReply,
    };
    await interactionHandler.handleInteraction(interaction as unknown as ChatInputCommandInteraction);

    expect(editReply).toHaveBeenCalledWith({
      content: '🧠 **Choose the Antigravity model** by replying with the option number:\n**1.** Model One\n**2.** Model Two',
    });

    const sent: string[] = [];
    await messageHandler.handleMessage(threadReply(buildThread('thread-model', 'channel-model', sent), '1'));

    expect(sent).toEqual(['✅ **Settings saved for all profiles**: 🤖 Antigravity · 🧠 Model One · ⚡ default']);
    expect((await storedCeoProfile(moduleFixture, 'channel-model:thread-model'))?.modelId).toBe('one');

    await app.close();
  });

  it('should open the /model selection of a guild channel in a thread answered without mention', async () => {
    seedAgentSettings(dataDir, 'channel-general:thread-selection');
    const moduleFixture: TestingModule = await createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(IAgentPortFactory)
      .useValue(agentFactory(agentId => new SelectableAgentFake(agentId)))
      .compile();
    const app = moduleFixture.createNestApplication();
    await app.listen(0, '127.0.0.1');

    const interactionHandler = moduleFixture.get<DiscordInteractionHandler>(DiscordInteractionHandler);
    const messageHandler = moduleFixture.get<DiscordMessageHandler>(DiscordMessageHandler);
    (moduleFixture.get<DiscordClientService>(DiscordClientService).getClient() as any).user = {
      id: 'bot-e2e-id',
    };

    const sent: string[] = [];
    const selectionThread = buildThread('thread-selection', 'channel-general', sent);
    const interaction = {
      isChatInputCommand: rs.fn().mockReturnValue(true),
      commandName: 'model',
      channelId: 'channel-general',
      inGuild: rs.fn().mockReturnValue(true),
      channel: { id: 'channel-general', isDMBased: rs.fn().mockReturnValue(false), isThread: rs.fn().mockReturnValue(false) },
      user: { username: 'alice', id: 'discord-user-777' },
      deferred: false,
      replied: false,
      deferReply: rs.fn(async () => {
        interaction.deferred = true;
      }),
      editReply: rs.fn().mockResolvedValue({ startThread: rs.fn().mockResolvedValue(selectionThread) }),
    };
    await interactionHandler.handleInteraction(interaction as unknown as ChatInputCommandInteraction);

    expect(sent).toEqual(['🧠 **Choose the Antigravity model** by replying with the option number:\n**1.** Model One\n**2.** Model Two']);

    const channelChatter = {
      author: { bot: false, id: 'discord-user-888' },
      channelId: 'channel-general',
      cleanContent: 'lunch?',
      content: 'lunch?',
      mentions: { has: rs.fn().mockReturnValue(false) },
      channel: { isDMBased: rs.fn().mockReturnValue(false), isThread: rs.fn().mockReturnValue(false), send: rs.fn() },
      startThread: rs.fn(),
    } as unknown as Message;
    await messageHandler.handleMessage(channelChatter);
    expect(channelChatter.startThread).not.toHaveBeenCalled();

    await messageHandler.handleMessage(threadReply(selectionThread, '1'));

    expect(sent.at(-1)).toBe('✅ **Settings saved for all profiles**: 🤖 Antigravity · 🧠 Model One · ⚡ default');
    expect((await storedCeoProfile(moduleFixture, 'channel-general:thread-selection'))?.modelId).toBe('one');

    await app.close();
  });

  it('should switch the agent through the /agent slash command in a bot-owned thread', async () => {
    seedAgentSettings(dataDir, 'channel-general:thread-agent');
    const createdAgentIds: string[] = [];
    const moduleFixture: TestingModule = await createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(IAgentPortFactory)
      .useValue(agentFactory((agentId) => {
        createdAgentIds.push(agentId);
        return new SelectableAgentFake(agentId);
      }))
      .compile();
    const app = moduleFixture.createNestApplication();
    await app.listen(0, '127.0.0.1');

    const interactionHandler = moduleFixture.get<DiscordInteractionHandler>(DiscordInteractionHandler);
    const messageHandler = moduleFixture.get<DiscordMessageHandler>(DiscordMessageHandler);
    (moduleFixture.get<DiscordClientService>(DiscordClientService).getClient() as any).user = {
      id: 'bot-e2e-id',
    };

    const sent: string[] = [];
    const selectionThread = buildThread('thread-agent', 'channel-general', sent);
    const startThread = rs.fn().mockResolvedValue(selectionThread);
    const interaction = {
      isChatInputCommand: rs.fn().mockReturnValue(true),
      commandName: 'agent',
      channelId: 'channel-general',
      inGuild: rs.fn().mockReturnValue(true),
      channel: { id: 'channel-general', isDMBased: rs.fn().mockReturnValue(false), isThread: rs.fn().mockReturnValue(false) },
      user: { username: 'alice', id: 'discord-user-777' },
      deferred: false,
      replied: false,
      deferReply: rs.fn(async () => {
        interaction.deferred = true;
      }),
      editReply: rs.fn().mockResolvedValue({ startThread }),
    };
    await interactionHandler.handleInteraction(interaction as unknown as ChatInputCommandInteraction);

    expect(interaction.editReply).toHaveBeenCalledWith({ content: '🧵 Choose the agent in the thread below.' });
    expect(startThread).toHaveBeenCalledWith({ name: 'Agent selection', autoArchiveDuration: 60 });
    expect(sent).toEqual(['🤖 **Choose the agent** by replying with the option number:\n**1.** Antigravity\n**2.** Claude Code']);

    await messageHandler.handleMessage(threadReply(selectionThread, '2'));
    expect(sent.at(-1)).toBe(
      '🧠 **Choose the Claude Code model** by replying with the option number:\n**1.** Model One\n**2.** Model Two',
    );

    await messageHandler.handleMessage(threadReply(selectionThread, '1'));

    expect(sent.at(-1)).toBe('✅ **Settings saved for all profiles**: 🤖 Claude Code · 🧠 Model One · ⚡ default');
    expect(createdAgentIds).toContain('claude');
    expect(await storedCeoProfile(moduleFixture, 'channel-general:thread-agent')).toMatchObject({
      agentId: 'claude',
      agentName: 'Claude Code',
      modelId: 'one',
    });

    await app.close();
  });

  it('should store the language the CEO detects and change it through the /language slash command', async () => {
    seedAgentSettings(dataDir, 'channel-general:thread-language');
    const agent = new ScriptedAgentFake(['Olá!\n<user_language>Brazilian Portuguese</user_language>', '¡Hola!']);
    const moduleFixture: TestingModule = await createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(IAgentPortFactory)
      .useValue(agentFactory(() => agent))
      .compile();
    const app = moduleFixture.createNestApplication();
    await app.listen(0, '127.0.0.1');

    const interactionHandler = moduleFixture.get<DiscordInteractionHandler>(DiscordInteractionHandler);
    const messageHandler = moduleFixture.get<DiscordMessageHandler>(DiscordMessageHandler);
    (moduleFixture.get<DiscordClientService>(DiscordClientService).getClient() as any).user = {
      id: 'bot-e2e-id',
    };
    const readLanguage = async () => (await moduleFixture.get(DataSource).query('SELECT "language" FROM "preferences"'))[0]?.language;

    const sent: string[] = [];
    const thread = buildThread('thread-language', 'channel-general', sent);
    await messageHandler.handleMessage(threadReply(thread, 'Oi'));

    expect(agent.prompts[0]).toContain('<user_language>language name in English</user_language>');
    expect(sent.some(message => message.startsWith('Olá!'))).toBe(true);
    expect(sent.join('\n')).not.toContain('<user_language>');
    expect(await readLanguage()).toBe('Brazilian Portuguese');

    const interaction = {
      isChatInputCommand: rs.fn().mockReturnValue(true),
      commandName: 'language',
      channelId: thread.id,
      inGuild: rs.fn().mockReturnValue(true),
      channel: thread,
      user: { username: 'alice', id: 'discord-user-777' },
      deferred: false,
      replied: false,
      deferReply: rs.fn(async () => {
        interaction.deferred = true;
      }),
      editReply: rs.fn().mockResolvedValue(undefined),
    };
    await interactionHandler.handleInteraction(interaction as unknown as ChatInputCommandInteraction);

    expect(interaction.editReply).toHaveBeenCalledWith({
      content: '🌐 **Current language**: Brazilian Portuguese\nReply with the language the agents should use to talk to you, such as "Spanish" or "Português".',
    });

    await messageHandler.handleMessage(threadReply(thread, 'Spanish'));

    expect(sent.at(-1)).toBe('✅ **Language saved**: Spanish');
    expect(await readLanguage()).toBe('Spanish');

    await messageHandler.handleMessage(threadReply(thread, 'Hola'));

    expect(agent.prompts).toHaveLength(2);
    expect(agent.prompts[1]).toContain('Write everything shown to the user in Spanish');

    await app.close();
  });

  describe('questions to the user', () => {
    const startApp = async (agents: Partial<IAgentPort>[]) => {
      const moduleFixture: TestingModule = await createTestingModule({
        imports: [AppModule],
      })
        .overrideProvider(IAgentPortFactory)
        .useValue(agentFactory(() => agents.shift()))
        .compile();
      const app = moduleFixture.createNestApplication();
      await app.listen(0, '127.0.0.1');
      (moduleFixture.get<DiscordClientService>(DiscordClientService).getClient() as any).user = { id: 'bot-e2e-id' };
      return { app, moduleFixture, messageHandler: moduleFixture.get<DiscordMessageHandler>(DiscordMessageHandler) };
    };

    const botThread = (threadMessages: string[]) => ({
      id: 'thread-questions',
      parentId: 'channel-questions',
      ownerId: 'bot-e2e-id',
      isDMBased: rs.fn().mockReturnValue(false),
      isThread: rs.fn().mockReturnValue(true),
      send: rs.fn().mockImplementation(async (content: string) => {
        threadMessages.push(content);
        return { edit: rs.fn().mockResolvedValue(undefined) };
      }),
    });

    const threadMessage = (thread: ReturnType<typeof botThread>, content: string) => ({
      author: { bot: false, id: 'discord-user-777' },
      channelId: 'thread-questions',
      cleanContent: content,
      content,
      mentions: { has: rs.fn().mockReturnValue(false) },
      channel: thread,
    }) as unknown as Message;

    it('should let the delegated agent interview the user one question at a time without the CEO', async () => {
      seedAgentSettings(dataDir, 'channel-questions:thread-questions');
      const ceo = new ScriptedAgentFake([
        '<delegate role="PRODUCT_OWNER" summary="Doing the work">Discover the refund approval feature.</delegate>',
        'The intent document is ready.',
      ]);
      const owner = new ScriptedAgentFake([
        'I understood refunds need approval.\n<question rationale="It defines the flow.">Who approves a refund?<option>The manager</option><option>Finance</option></question>\n<question>What is the maximum amount?</question>',
        'Document at /tmp/agent-remote-control/intents/refunds.md',
      ]);
      const { app, messageHandler } = await startApp([ceo, owner]);
      const threadMessages: string[] = [];
      const thread = botThread(threadMessages);

      const turn = messageHandler.handleMessage(threadMessage(thread, 'I want refund approvals'));
      await rs.waitFor(() => {
        expect(threadMessages.some(content => content.includes('❓ **Question 1/2** · Product Owner Agent'))).toBe(true);
      });
      await messageHandler.handleMessage(threadMessage(thread, '7'));
      await messageHandler.handleMessage(threadMessage(thread, '2'));
      await messageHandler.handleMessage(threadMessage(thread, 'R$ 500'));
      await turn;

      expect(threadMessages.find(content => content.includes('Question 1/2'))).toMatch(/^❓/);
      expect(threadMessages.some(content => content.includes('I understood refunds need approval.'))).toBe(false);
      expect(threadMessages.some(content => content.startsWith('⚠️ Invalid option'))).toBe(true);
      expect(threadMessages.some(content => content.includes('❓ **Question 2/2**'))).toBe(true);
      expect(threadMessages).toContain('✅ Answers sent to **Product Owner Agent**.');
      expect(owner.prompts[0]).toContain('Product Owner Agent');
      expect(owner.prompts[1]).toContain('<answer question="Who approves a refund?" option="2">Finance</answer>');
      expect(owner.prompts[1]).toContain('<answer question="What is the maximum amount?" kind="other">R$ 500</answer>');
      expect(ceo.prompts).toHaveLength(2);
      expect(ceo.prompts[1]).toContain('<agent_result role="PRODUCT_OWNER" agent="agy" model="Fast Model" effort="default">\nDocument at /tmp/agent-remote-control/intents/refunds.md\n</agent_result>');
      expect(threadMessages).toContain(`The intent document is ready.\n${FOOTER}`);

      await app.close();
    });

    it('should cancel everything and unlock the conversation through /cancel while a question waits', async () => {
      seedAgentSettings(dataDir, 'channel-questions:thread-questions');
      const ceo = new ScriptedAgentFake(['<question>Which project?<option>Backend</option></question>', 'Hello again.']);
      const { app, moduleFixture, messageHandler } = await startApp([ceo]);
      const threadMessages: string[] = [];
      const thread = botThread(threadMessages);

      const turn = messageHandler.handleMessage(threadMessage(thread, 'Plan something'));
      await rs.waitFor(() => {
        expect(threadMessages.some(content => content.includes('❓ **Question 1/1** · CEO'))).toBe(true);
      });
      const reply = rs.fn().mockResolvedValue(undefined);
      await moduleFixture.get<DiscordInteractionHandler>(DiscordInteractionHandler).handleInteraction({
        isChatInputCommand: rs.fn().mockReturnValue(true),
        commandName: 'cancel',
        channelId: 'thread-questions',
        inGuild: rs.fn().mockReturnValue(true),
        channel: { id: 'thread-questions', isThread: rs.fn().mockReturnValue(true), parentId: 'channel-questions' },
        deferred: false,
        replied: false,
        reply,
        followUp: rs.fn().mockResolvedValue(undefined),
      } as unknown as ChatInputCommandInteraction);
      await turn;

      expect(reply).toHaveBeenCalledWith({ content: '🛑 **Cancellation requested.** The active turn will be stopped.', ephemeral: true });
      expect(threadMessages.some(content => content.startsWith('⚠️ **Turn cancelled by the user.**'))).toBe(true);

      await messageHandler.handleMessage(threadMessage(thread, 'Hi'));

      expect(ceo.prompts.at(-1)).toContain('Hi');
      expect(threadMessages.some(content => content.startsWith('Hello again.'))).toBe(true);

      await app.close();
    });
  });
});
