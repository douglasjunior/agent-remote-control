import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core';
import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';

import {
  acpHarness,
  acpSdkMockModule,
  advertiseHttpMcp,
  createProcessRunnerMock,
  expectHttpMcpServerAttached,
  resetAcpHarness,
  streamMockModule,
} from '../testing/acp-adapter-test-harness.js';
import { StubFileSystem } from '../testing/stub-file-system.port.js';

import { CodexAdapter } from './codex.adapter.js';


rs.mock('node:stream', () => streamMockModule());
rs.mock('@agentclientprotocol/sdk', () => acpSdkMockModule());

function fileSystemStub(binaryPath: string | null = '/usr/local/bin/codex'): StubFileSystem {
  const fileSystem = new StubFileSystem();
  if (binaryPath) {
    fileSystem.addBinary('codex', binaryPath);
  }
  return fileSystem;
}

function buildAdapter(fileSystem: StubFileSystem = fileSystemStub()) {
  const { runner, spawn } = createProcessRunnerMock();
  return { adapter: new CodexAdapter(fileSystem, runner), spawn, runner };
}

function spawnCall(spawn: ReturnType<typeof createProcessRunnerMock>['spawn']) {
  const [command, args, options] = spawn.mock.calls[0] ?? [];
  return {
    command,
    args: args as readonly string[],
    options: options as { cwd?: string; env?: NodeJS.ProcessEnv },
  };
}

function modeConfigOption(currentValue: string, values: readonly string[]) {
  return {
    id: 'mode',
    type: 'select' as const,
    name: 'Mode',
    category: 'mode',
    currentValue,
    options: values.map(value => ({ value, name: value })),
  };
}

describe('CodexAdapter', () => {
  it('should attach an HTTP MCP server to new and loaded sessions when the CLI advertises it', async () => {
    advertiseHttpMcp();

    await expectHttpMcpServerAttached(buildAdapter().adapter);
  });

  const originalEnv = { CODEX_PATH: process.env.CODEX_PATH, CODEX_CONFIG: process.env.CODEX_CONFIG };

  beforeEach(() => {
    resetAcpHarness();
    delete process.env.CODEX_PATH;
    delete process.env.CODEX_CONFIG;
  });

  afterEach(() => {
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  it('should identify itself as the codex agent', () => {
    expect(buildAdapter().adapter.agentName).toBe('codex');
  });

  describe('spawnAgentProcess', () => {
    it('should run the installed codex-acp bridge with the current Node.js', async () => {
      const { adapter, spawn } = buildAdapter();

      await adapter.connect();

      const { command, args } = spawnCall(spawn);
      expect(command).toBe(process.execPath);
      expect(args).toHaveLength(1);
      expect(args[0]).toMatch(/@agentclientprotocol[/\\]codex-acp[/\\]dist[/\\]index\.js$/);
      expect(existsSync(args[0]!)).toBe(true);
    });

    it('should run outside the host application directory without host credentials', async () => {
      process.env.DISCORD_BOT_TOKEN = 'bot-token';
      const { adapter, spawn } = buildAdapter();

      await adapter.connect();

      const { options } = spawnCall(spawn);
      expect(options).toMatchObject({ cwd: tmpdir(), stdio: ['pipe', 'pipe', 'pipe'] });
      expect(options.env?.DISCORD_BOT_TOKEN).toBeUndefined();
      delete process.env.DISCORD_BOT_TOKEN;
    });
  });

  describe('Codex executable', () => {
    it('should point the bridge at the codex CLI found in PATH', async () => {
      const { adapter, spawn } = buildAdapter(fileSystemStub('/usr/local/bin/codex'));

      await adapter.connect();

      expect(spawnCall(spawn).options.env?.CODEX_PATH).toBe('/usr/local/bin/codex');
    });

    it('should keep an executable the user already set', async () => {
      process.env.CODEX_PATH = '/opt/codex';
      const { adapter, spawn } = buildAdapter(fileSystemStub('/usr/local/bin/codex'));

      await adapter.connect();

      expect(spawnCall(spawn).options.env?.CODEX_PATH).toBe('/opt/codex');
    });

    it('should not start the bridge, which would run its bundled binary, when codex is not in PATH', async () => {
      const { adapter, spawn } = buildAdapter(fileSystemStub(null));

      await expect(adapter.connect()).rejects.toThrow('The codex agent CLI was not found in PATH (codex is not on the PATH).');
      expect(spawn).not.toHaveBeenCalled();
    });
  });

  describe('skill listing budget', () => {
    const codexConfig = (spawn: ReturnType<typeof createProcessRunnerMock>['spawn']) =>
      JSON.parse(spawnCall(spawn).options.env?.CODEX_CONFIG ?? '{}') as Record<string, unknown>;

    it('should raise the tokens Codex keeps for the skill listing to its maximum', async () => {
      const { adapter, spawn } = buildAdapter();

      await adapter.connect();

      expect(codexConfig(spawn)).toEqual({ 'skills.max_context_tokens': 10_000 });
    });

    it('should merge the user config over the budget', async () => {
      process.env.CODEX_CONFIG = JSON.stringify({ 'skills.max_context_tokens': 4000, model: 'gpt-5' });
      const { adapter, spawn } = buildAdapter();

      await adapter.connect();

      expect(codexConfig(spawn)).toEqual({ 'skills.max_context_tokens': 4000, model: 'gpt-5' });
    });

    it.each([['not json'], ['[1, 2]'], ['null']])('should ignore a user config that is not a JSON object: %s', async (config) => {
      process.env.CODEX_CONFIG = config;
      const { adapter, spawn } = buildAdapter();

      await adapter.connect();

      expect(codexConfig(spawn)).toEqual({ 'skills.max_context_tokens': 10_000 });
    });
  });

  describe('session mode', () => {
    it('should run new sessions in full access mode', async () => {
      const { adapter } = buildAdapter();
      await adapter.connect();
      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'session-1',
        configOptions: [modeConfigOption('agent', ['read-only', 'agent', 'agent-full-access'])],
      });

      await adapter.createSession('/repo');

      expect(acpHarness.connectionInstance?.setSessionConfigOption).toHaveBeenCalledWith({
        sessionId: 'session-1',
        configId: 'mode',
        value: 'agent-full-access',
      });
    });
  });

  describe('getQuota', () => {
    const rateLimits = {
      rateLimits: {
        primary: { usedPercent: 25, windowDurationMins: 300, resetsAt: 1_793_413_800 },
      },
    };

    function fakeAppServer(reply: (request: { id?: number; method: string }) => string | undefined) {
      const proc = new EventEmitter() as EventEmitter & {
        stdin: { write: ReturnType<typeof rs.fn> };
        stdout: EventEmitter;
        kill: ReturnType<typeof rs.fn>;
      };
      proc.stdout = new EventEmitter();
      proc.kill = rs.fn();
      proc.stdin = {
        write: rs.fn((line: string) => {
          const response = reply(JSON.parse(line));
          if (response !== undefined) {
            queueMicrotask(() => proc.stdout.emit('data', Buffer.from(response)));
          }
        }),
      };
      return proc;
    }

    const respond = (result: object) => (request: { id?: number; method: string }) => {
      if (request.method === 'initialize') return `${JSON.stringify({ id: 1, result: {} })}\n`;
      if (request.method === 'account/rateLimits/read') {
        return `not json\nnull\n${JSON.stringify({ id: 7 })}\n${JSON.stringify({ id: 2, ...result })}\n`;
      }
      return undefined;
    };

    it('should read the rate limits from codex app-server', async () => {
      const { adapter, spawn } = buildAdapter(fileSystemStub('/usr/bin/codex'));
      const proc = fakeAppServer(respond({ result: rateLimits }));
      spawn.mockReturnValueOnce(proc as never);

      const quota = await adapter.getQuota();

      expect(spawn.mock.calls[0]?.[0]).toBe('/usr/bin/codex');
      expect(spawn.mock.calls[0]?.[1]).toEqual(['app-server']);
      expect(proc.stdin.write.mock.calls.map(([line]) => JSON.parse(line).method)).toEqual([
        'initialize',
        'initialized',
        'account/rateLimits/read',
      ]);
      expect(quota?.groups[0]?.buckets[0]).toMatchObject({ id: 'primary', remainingFraction: 0.75 });
      expect(proc.kill).toHaveBeenCalled();
    });

    describe('rate limits', () => {
      const quotaOf = async (result: unknown) => {
        const { adapter, spawn } = buildAdapter(fileSystemStub('/usr/bin/codex'));
        spawn.mockReturnValueOnce(fakeAppServer(respond({ result })) as never);
        return adapter.getQuota();
      };

      it('should map the primary and secondary windows', async () => {
        const quota = await quotaOf({
          rateLimits: {
            primary: { usedPercent: 25, windowDurationMins: 300, resetsAt: 1_793_413_800 },
            secondary: { usedPercent: 60.5, windowDurationMins: 10_080, resetsAt: 1_793_916_000 },
          },
        });

        expect(quota?.groups).toEqual([
          {
            name: 'Codex',
            buckets: [
              {
                id: 'primary',
                name: '5h limit',
                window: '5h',
                remainingFraction: 0.75,
                resetTime: '2026-10-31T02:30:00.000Z',
              },
              {
                id: 'secondary',
                name: '7d limit',
                window: '7d',
                remainingFraction: 0.395,
                resetTime: '2026-11-05T22:00:00.000Z',
              },
            ],
          },
        ]);
      });

      it('should name windows by minutes and clamp the fraction', async () => {
        const quota = await quotaOf({ rateLimits: { primary: { usedPercent: 130, windowDurationMins: 45 } } });

        expect(quota?.groups[0]?.buckets[0]).toEqual({
          id: 'primary',
          name: '45m limit',
          window: '45m',
          remainingFraction: 0,
          resetTime: undefined,
        });
      });

      it('should fall back to the window key without a duration', async () => {
        const quota = await quotaOf({ rateLimits: { secondary: { usedPercent: 10, windowDurationMins: null } } });

        expect(quota?.groups[0]?.buckets[0]).toMatchObject({ name: 'secondary limit', window: 'secondary' });
      });

      it.each([
        ['null windows', { rateLimits: { primary: null, secondary: null } }],
        ['a window without a numeric usedPercent', { rateLimits: { primary: { usedPercent: 'x' } } }],
        ['rateLimits that is not an object', { rateLimits: [] }],
        ['no rateLimits', {}],
      ])('should return undefined for %s', async (_case, result) => {
        expect(await quotaOf(result)).toBeUndefined();
      });
    });

    it('should prefer CODEX_PATH over the PATH lookup', async () => {
      rs.stubEnv('CODEX_PATH', '/opt/codex');
      const { adapter, spawn } = buildAdapter(fileSystemStub('/usr/bin/codex'));
      spawn.mockReturnValueOnce(fakeAppServer(respond({ result: rateLimits })) as never);

      await adapter.getQuota();

      expect(spawn.mock.calls[0]?.[0]).toBe('/opt/codex');
      rs.unstubAllEnvs();
    });

    it('should return undefined when codex is not installed', async () => {
      rs.stubEnv('CODEX_PATH', '');
      const { adapter, spawn } = buildAdapter(fileSystemStub(null));

      expect(await adapter.getQuota()).toBeUndefined();
      expect(spawn).not.toHaveBeenCalled();
      rs.unstubAllEnvs();
    });

    it('should return undefined when the server answers with an error', async () => {
      const { adapter, spawn } = buildAdapter(fileSystemStub('/usr/bin/codex'));
      const proc = fakeAppServer(respond({ error: { message: 'no auth' } }));
      spawn.mockReturnValueOnce(proc as never);

      expect(await adapter.getQuota()).toBeUndefined();
      expect(proc.kill).toHaveBeenCalled();
    });

    it('should return undefined when the server exits or fails to start', async () => {
      const { adapter, spawn } = buildAdapter(fileSystemStub('/usr/bin/codex'));
      const exiting = fakeAppServer(() => undefined);
      spawn.mockReturnValueOnce(exiting as never);
      const pending = adapter.getQuota();
      exiting.emit('exit');
      expect(await pending).toBeUndefined();

      const failing = fakeAppServer(() => undefined);
      spawn.mockReturnValueOnce(failing as never);
      const failed = adapter.getQuota();
      failing.emit('error', new Error('ENOENT'));
      expect(await failed).toBeUndefined();

      spawn.mockImplementationOnce(() => {
        throw 'x';
      });
      expect(await adapter.getQuota()).toBeUndefined();
    });

    it('should give up when the server does not answer in time', async () => {
      rs.useFakeTimers();
      const { adapter, spawn } = buildAdapter(fileSystemStub('/usr/bin/codex'));
      const proc = fakeAppServer(() => undefined);
      spawn.mockReturnValueOnce(proc as never);

      const pending = adapter.getQuota();
      await rs.advanceTimersByTimeAsync(10_000);

      expect(await pending).toBeUndefined();
      expect(proc.kill).toHaveBeenCalled();
      rs.useRealTimers();
    });
  });
});
