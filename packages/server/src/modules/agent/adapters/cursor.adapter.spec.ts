import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core';
import { tmpdir } from 'node:os';

import { RuntimeSettingsService } from '../../settings/services/runtime-settings.service.js';
import {
  acpHarness,
  acpSdkMockModule,
  advertiseHttpMcp,
  createProcessRunnerMock,
  expectHttpMcpServerAttached,
  modelConfigOption,
  resetAcpHarness,
  streamMockModule,
} from '../testing/acp-adapter-test-harness.js';
import { StubFileSystem } from '../testing/stub-file-system.port.js';
import { StubProcessRunner } from '../testing/stub-process-runner.port.js';

import { CursorAdapter } from './cursor.adapter.js';


rs.mock('node:stream', () => streamMockModule());
rs.mock('@agentclientprotocol/sdk', () => acpSdkMockModule());

function fileSystemStub(binariesInPath: readonly string[] = []): StubFileSystem {
  const fileSystem = new StubFileSystem();
  binariesInPath.forEach(binary => fileSystem.addBinary(binary));
  return fileSystem;
}

function buildAdapter(fileSystem: StubFileSystem = fileSystemStub(['cursor-agent'])) {
  const { runner, spawn } = createProcessRunnerMock();
  return { adapter: new CursorAdapter(fileSystem, runner, new RuntimeSettingsService()), spawn };
}

function spawnCall(spawn: ReturnType<typeof createProcessRunnerMock>['spawn']) {
  const [command, args, options] = spawn.mock.calls[0] ?? [];
  return {
    command,
    args: args as readonly string[],
    options: options as { cwd?: string; env?: NodeJS.ProcessEnv },
  };
}

describe('CursorAdapter', () => {
  it('should attach an HTTP MCP server to new and loaded sessions when the CLI advertises it', async () => {
    advertiseHttpMcp();

    await expectHttpMcpServerAttached(buildAdapter().adapter);
  });

  beforeEach(() => {
    resetAcpHarness();
  });

  it('should identify itself as the cursor agent', () => {
    expect(buildAdapter().adapter.agentName).toBe('cursor');
  });

  describe('spawnAgentProcess', () => {
    it('should run the Cursor CLI in ACP mode with every interactive approval turned off', async () => {
      const { adapter, spawn } = buildAdapter();

      await adapter.connect();

      const { command, args, options } = spawnCall(spawn);
      expect(command).toBe('cursor-agent');
      expect(args).toEqual(['--force', '--sandbox', 'disabled', '--trust', '--approve-mcps', 'acp']);
      expect(options).toMatchObject({ cwd: tmpdir(), stdio: ['pipe', 'pipe', 'pipe'] });
    });

    it('should fall back to the agent binary when only it is installed', async () => {
      const { adapter, spawn } = buildAdapter(fileSystemStub(['agent']));

      await adapter.connect();

      expect(spawnCall(spawn).command).toBe('agent');
    });

    it('should try cursor-agent when no Cursor binary is in PATH', async () => {
      const { adapter, spawn } = buildAdapter(fileSystemStub());

      await adapter.connect();

      expect(spawnCall(spawn).command).toBe('cursor-agent');
    });

    it('should withhold host credentials from the agent', async () => {
      process.env.DISCORD_BOT_TOKEN = 'bot-token';
      const { adapter, spawn } = buildAdapter();

      await adapter.connect();

      expect(spawnCall(spawn).options.env?.DISCORD_BOT_TOKEN).toBeUndefined();
      delete process.env.DISCORD_BOT_TOKEN;
    });
  });

  describe('blocking Cursor requests', () => {
    it('should send a question back to the final response', async () => {
      const { adapter } = buildAdapter();
      await adapter.connect();

      const result = await acpHarness.lastClient?.extensionRequest('cursor/ask_question', { question: 'Which DB?' });

      expect(result).toEqual({
        outcome: { outcome: 'skipped', reason: expect.stringContaining('Write your question in your final response with the <question> tags') },
      });
    });

    it('should decline plan approval and keep the agent working', async () => {
      const { adapter } = buildAdapter();
      await adapter.connect();

      const result = await acpHarness.lastClient?.extensionRequest('cursor/create_plan', { plan: [] });

      expect(result).toEqual({
        outcome: { outcome: 'rejected', reason: expect.stringContaining('Carry out the task') },
      });
    });
  });

  describe('models', () => {
    it('should show the reasoning level encoded in the model id', async () => {
      const { adapter } = buildAdapter();
      await adapter.connect();
      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'session-1',
        configOptions: [
          modelConfigOption({
            currentValue: 'default[]',
            options: [
              { value: 'default[]', name: 'Auto' },
              { value: 'claude-opus-5[thinking=true,context=300k,effort=high,fast=false]', name: 'claude-opus-5' },
              { value: 'gpt-5[reasoning=medium,fast=true]', name: 'gpt-5' },
              { value: 'composer[fast=false]', name: 'composer' },
              { value: 'plain-model', name: 'Plain', description: 'No params' },
            ],
          }),
        ],
      });

      await adapter.createSession('/repo');

      expect(adapter.getAvailableModels()?.availableModels).toEqual([
        { modelId: 'default[]', name: 'Auto', displayName: 'Auto', description: undefined },
        {
          modelId: 'claude-opus-5[thinking=true,context=300k,effort=high,fast=false]',
          name: 'claude-opus-5 (high)',
          displayName: 'claude-opus-5 (high)',
          description: 'thinking=true, context=300k, effort=high, fast=false',
        },
        {
          modelId: 'gpt-5[reasoning=medium,fast=true]',
          name: 'gpt-5 (medium, fast)',
          displayName: 'gpt-5 (medium, fast)',
          description: 'reasoning=medium, fast=true',
        },
        { modelId: 'composer[fast=false]', name: 'composer', displayName: 'composer', description: 'fast=false' },
        { modelId: 'plain-model', name: 'Plain', displayName: 'Plain', description: 'No params' },
      ]);
    });
  });
});

describe('CursorAdapter quota', () => {
  const realPlatform = process.platform;

  const jwt = (payload: object) => `h.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.s`;
  const DAY = 86_400_000;
  const start = Date.UTC(2026, 10, 1);
  const usage = (overrides: object = {}) => ({
    billingCycleStart: String(start),
    billingCycleEnd: String(start + 30 * DAY),
    planUsage: { totalPercentUsed: 40, autoPercentUsed: 10, apiPercentUsed: 120 },
    ...overrides,
  });

  let fetchMock: ReturnType<typeof rs.fn>;
  let runner: StubProcessRunner;
  let fileSystem: StubFileSystem;

  const setPlatform = (platform: NodeJS.Platform) => Object.defineProperty(process, 'platform', { value: platform });
  const respond = (body: unknown, status = 200) => fetchMock.mockResolvedValue({ ok: status < 400, status, json: async () => body });
  const quota = () => new CursorAdapter(fileSystem, runner, new RuntimeSettingsService()).getQuota();

  beforeEach(() => {
    fetchMock = rs.fn();
    rs.stubGlobal('fetch', fetchMock);
    runner = new StubProcessRunner();
    fileSystem = new StubFileSystem();
    setPlatform('linux');
    rs.stubEnv('CURSOR_AUTH_TOKEN', '');
    rs.stubEnv('CURSOR_API_ENDPOINT', '');
    rs.stubEnv('AGENT_CLI_CREDENTIAL_STORE', '');
    rs.stubEnv('XDG_CONFIG_HOME', '/xdg');
    rs.stubEnv('APPDATA', '');
  });

  afterEach(() => {
    setPlatform(realPlatform);
    rs.unstubAllGlobals();
    rs.unstubAllEnvs();
  });

  it('should read the plan usage with the token of the environment and map the monthly cycle', async () => {
    rs.stubEnv('CURSOR_AUTH_TOKEN', ' token ');
    rs.stubEnv('CURSOR_API_ENDPOINT', 'https://cursor.example/');
    respond(usage());

    expect(await quota()).toEqual({
      groups: [
        {
          name: 'Cursor',
          buckets: [
            { id: 'included', name: 'Included usage', window: 'monthly', remainingFraction: 0.6, resetTime: new Date(start + 30 * DAY).toISOString(), description: 'Usage included in the plan' },
            { id: 'auto', name: 'Auto', window: 'monthly', remainingFraction: 0.9, resetTime: new Date(start + 30 * DAY).toISOString() },
            { id: 'api', name: 'API', window: 'monthly', remainingFraction: 0, resetTime: new Date(start + 30 * DAY).toISOString() },
          ],
        },
      ],
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe('https://cursor.example/aiserver.v1.DashboardService/GetCurrentPeriodUsage');
    expect(init).toMatchObject({ method: 'POST', body: '{}' });
    expect(init.headers.authorization).toBe('Bearer token');
  });

  it.each([
    [1, 'daily'],
    [7, 'weekly'],
    [3, 'cycle'],
  ])('should name a cycle of %d days %s', async (days, window) => {
    rs.stubEnv('CURSOR_AUTH_TOKEN', 'token');
    respond(usage({ billingCycleEnd: start + days * DAY }));

    expect((await quota())?.groups[0]?.buckets[0]?.window).toBe(window);
  });

  it('should derive the included usage from the spend without a percent, and read a cycle without dates', async () => {
    rs.stubEnv('CURSOR_AUTH_TOKEN', 'token');
    respond({ planUsage: { limit: '2000', includedSpend: '500' } });

    const [included, auto] = (await quota())!.groups[0]!.buckets;

    expect(included).toEqual({ id: 'included', name: 'Included usage', window: 'cycle', remainingFraction: 0.75, description: 'Usage included in the plan' });
    expect(auto).toEqual({ id: 'auto', name: 'Auto', window: 'cycle', remainingFraction: 1 });
  });

  it('should count nothing used when the plan reports neither percent nor spend', async () => {
    rs.stubEnv('CURSOR_AUTH_TOKEN', 'token');
    respond({ planUsage: {} });

    expect((await quota())?.groups[0]?.buckets[0]?.remainingFraction).toBe(1);
  });

  it.each([
    ['a plan without usage', { billingCycleStart: '1' }, 200],
    ['an unexpected payload', { planUsage: { totalPercentUsed: 'x' } }, 200],
    ['a refused token', {}, 401],
  ])('should report no quota for %s', async (_name, body, status) => {
    rs.stubEnv('CURSOR_AUTH_TOKEN', 'token');
    respond(body, status);

    expect(await quota()).toBeUndefined();
  });

  it.each([new Error('offline'), 'offline'])('should report no quota when the request fails (%#)', async (failure) => {
    rs.stubEnv('CURSOR_AUTH_TOKEN', 'token');
    fetchMock.mockRejectedValue(failure);

    expect(await quota()).toBeUndefined();
  });

  it('should never send an expired token, and send one it cannot read the expiry of', async () => {
    rs.stubEnv('CURSOR_AUTH_TOKEN', jwt({ exp: 1 }));
    expect(await quota()).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();

    respond(usage());
    for (const token of [jwt({ exp: Math.floor(Date.now() / 1000) + 3600 }), jwt({}), 'h.!!!.s']) {
      rs.stubEnv('CURSOR_AUTH_TOKEN', token);
      expect(await quota()).toBeDefined();
    }
  });

  it('should read the token from the macOS Keychain, and have none when it is missing', async () => {
    setPlatform('darwin');
    runner.runResult = async () => ({ exitCode: 0, output: 'keychain-token\n' });
    respond(usage());

    expect(await quota()).toBeDefined();
    expect(runner.runs[0]).toMatchObject({ command: '/usr/bin/security', args: ['find-generic-password', '-a', 'cursor-user', '-s', 'cursor-access-token', '-w'] });
    expect((fetchMock.mock.calls[0]![1] as { headers: Record<string, string> }).headers.authorization).toBe('Bearer keychain-token');

    runner.runResult = async () => ({ exitCode: 44, output: '' });
    expect(await quota()).toBeUndefined();
    runner.runResult = async () => ({ exitCode: 0, output: '  ' });
    expect(await quota()).toBeUndefined();
  });

  it.each([
    ['darwin', 'file', '/.cursor/auth.json'],
    ['linux', '', '/xdg/cursor/auth.json'],
    ['win32', '', '/AppData/Roaming/Cursor/auth.json'],
  ] as const)('should read the token from the auth file on %s with store %j', async (platform, store, suffix) => {
    setPlatform(platform);
    rs.stubEnv('AGENT_CLI_CREDENTIAL_STORE', store);
    fileSystem.text = JSON.stringify({ accessToken: ' file-token ' });
    respond(usage());

    expect(await quota()).toBeDefined();
    expect(fileSystem.reads[0]?.endsWith(suffix)).toBe(true);
  });

  it('should take the auth file from APPDATA and XDG defaults', async () => {
    fileSystem.text = JSON.stringify({ accessToken: 'file-token' });
    respond(usage());
    setPlatform('win32');
    rs.stubEnv('APPDATA', '/appdata');
    await quota();
    setPlatform('linux');
    rs.stubEnv('XDG_CONFIG_HOME', '');
    await quota();

    expect(fileSystem.reads).toEqual(['/appdata/Cursor/auth.json', expect.stringMatching(/\/\.config\/cursor\/auth\.json$/)]);
  });

  it.each([
    ['a memory store on macOS', 'darwin', 'memory', 'ignored'],
    ['a missing auth file', 'linux', '', null],
    ['an auth file that is not JSON', 'linux', '', '{'],
    ['an auth file without a token', 'linux', '', '{"token":"x"}'],
    ['an auth file with a blank token', 'linux', '', '{"accessToken":"  "}'],
  ] as const)('should have no token with %s', async (_name, platform, store, text) => {
    setPlatform(platform);
    rs.stubEnv('AGENT_CLI_CREDENTIAL_STORE', store);
    fileSystem.text = text;

    expect(await quota()).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
