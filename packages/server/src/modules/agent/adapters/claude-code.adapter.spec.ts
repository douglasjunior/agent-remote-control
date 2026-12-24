import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';

import type { ChildSpawnOptions } from '../../child-processes/ports/child-spawner.port.js';
import {
  acpHarness,
  acpSdkMockModule,
  advertiseHttpMcp,
  createProcessRunnerMock,
  expectHttpMcpServerAttached,
  resetAcpHarness,
  streamMockModule,
} from '../testing/acp-adapter-test-harness.js';
import { StubAgentCliResolver } from '../testing/stub-agent-cli-resolver.js';

import { ClaudeCodeAdapter } from './claude-code.adapter.js';


rs.mock('node:stream', () => streamMockModule());
rs.mock('@agentclientprotocol/sdk', () => acpSdkMockModule());

function buildAdapter(resolver: StubAgentCliResolver = new StubAgentCliResolver({ claude: '/usr/local/bin/claude' })) {
  const { runner, spawn } = createProcessRunnerMock();
  return { adapter: new ClaudeCodeAdapter(resolver, runner), spawn, runner };
}

function spawnCall(spawn: ReturnType<typeof createProcessRunnerMock>['spawn']) {
  const [command, args, options] = spawn.mock.calls[0] ?? [];
  return {
    command,
    args: args as readonly string[],
    options: options as ChildSpawnOptions,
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

describe('ClaudeCodeAdapter', () => {
  it('should attach an HTTP MCP server to new and loaded sessions when the CLI advertises it', async () => {
    advertiseHttpMcp();

    await expectHttpMcpServerAttached(buildAdapter().adapter);
  });

  const originalExecutable = process.env.CLAUDE_CODE_EXECUTABLE;

  beforeEach(() => {
    resetAcpHarness();
    delete process.env.CLAUDE_CODE_EXECUTABLE;
  });

  afterEach(() => {
    if (originalExecutable === undefined) {
      delete process.env.CLAUDE_CODE_EXECUTABLE;
    } else {
      process.env.CLAUDE_CODE_EXECUTABLE = originalExecutable;
    }
  });

  it('should identify itself as the claude agent', () => {
    expect(buildAdapter().adapter.agentName).toBe('claude');
  });

  describe('spawnAgentProcess', () => {
    it('should run the installed claude-agent-acp entry point with node', async () => {
      const { adapter, spawn } = buildAdapter();

      await adapter.connect();

      const { command, args } = spawnCall(spawn);
      expect(command).toBe(process.execPath);
      expect(args).toHaveLength(1);
      expect(args[0]).toMatch(/@agentclientprotocol[/\\]claude-agent-acp[/\\]dist[/\\]index\.js$/);
      expect(existsSync(args[0]!)).toBe(true);
    });

    it('should run outside the host application directory with piped stdio', async () => {
      const { adapter, spawn } = buildAdapter();

      await adapter.connect();

      const { options } = spawnCall(spawn);
      expect(options).toMatchObject({ cwd: tmpdir(), stdio: ['pipe', 'pipe', 'pipe'] });
    });
  });

  describe('skill listing budget', () => {
    it('should raise the characters Claude Code keeps for the skill listing', async () => {
      const { adapter, spawn } = buildAdapter();

      await adapter.connect();

      expect(spawnCall(spawn).options.env?.SLASH_COMMAND_TOOL_CHAR_BUDGET).toBe('100000');
    });

    it('should set the budget over one the environment already has', async () => {
      process.env.SLASH_COMMAND_TOOL_CHAR_BUDGET = '20000';
      const { adapter, spawn } = buildAdapter();

      await adapter.connect();

      expect(spawnCall(spawn).options.env?.SLASH_COMMAND_TOOL_CHAR_BUDGET).toBe('100000');
      delete process.env.SLASH_COMMAND_TOOL_CHAR_BUDGET;
    });
  });

  describe('artifacts', () => {
    it('should enable Claude Code artifacts in the session', async () => {
      const { adapter, spawn } = buildAdapter();

      await adapter.connect();

      expect(spawnCall(spawn).options.env?.CLAUDE_CODE_ARTIFACT).toBe('1');
    });
  });

  describe('Claude Code executable', () => {
    it('should point the agent at the claude CLI the resolver found', async () => {
      const { adapter, spawn } = buildAdapter(new StubAgentCliResolver({ claude: 'C:\\Users\\me\\.local\\bin\\claude.exe' }));

      await adapter.connect();

      expect(spawnCall(spawn).options.env?.CLAUDE_CODE_EXECUTABLE).toBe('C:\\Users\\me\\.local\\bin\\claude.exe');
    });

    it('should drop an executable inherited from the server environment, which a Claude Code session exports', async () => {
      process.env.CLAUDE_CODE_EXECUTABLE = '/custom/bin/claude';
      const { adapter, spawn } = buildAdapter();

      await adapter.connect();

      expect(spawnCall(spawn).options.env?.CLAUDE_CODE_EXECUTABLE).toBe('/usr/local/bin/claude');
    });

    it('should not start the agent, whose SDK would run its bundled binary, when claude is not installed', async () => {
      process.env.CLAUDE_CODE_EXECUTABLE = '/custom/bin/claude';
      const { adapter, spawn } = buildAdapter(new StubAgentCliResolver());

      await expect(adapter.connect()).rejects.toThrow(
        'Claude Code is not installed on this computer. Install it, then press Check again in Settings › Agents.',
      );
      expect(spawn).not.toHaveBeenCalled();
    });
  });

  describe('permission mode', () => {
    it('should run new sessions with bypassPermissions', async () => {
      const { adapter } = buildAdapter();
      await adapter.connect();
      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'session-1',
        configOptions: [modeConfigOption('auto', ['default', 'auto', 'bypassPermissions'])],
      });

      await adapter.createSession('/repo');

      expect(acpHarness.connectionInstance?.setSessionConfigOption).toHaveBeenCalledWith({
        sessionId: 'session-1',
        configId: 'mode',
        value: 'bypassPermissions',
      });
    });

    it('should restore bypassPermissions on a loaded session', async () => {
      const { adapter } = buildAdapter();
      acpHarness.pendingConnectionOverrides = {
        initialize: rs.fn(async () => ({ agentCapabilities: { loadSession: true } })),
        loadSession: rs.fn(async () => ({
          configOptions: [modeConfigOption('auto', ['auto', 'bypassPermissions'])],
        })),
      };
      await adapter.connect();

      await expect(adapter.loadSession('/repo', 'claude-session')).resolves.toBe(true);

      expect(acpHarness.connectionInstance?.setSessionConfigOption).toHaveBeenCalledWith({
        sessionId: 'claude-session',
        configId: 'mode',
        value: 'bypassPermissions',
      });
    });

    it('should keep the session when the agent does not offer bypassPermissions', async () => {
      const { adapter } = buildAdapter();
      await adapter.connect();
      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'session-1',
        configOptions: [modeConfigOption('default', ['default', 'auto'])],
      });

      await adapter.createSession('/repo');

      expect(adapter.currentSessionId).toBe('session-1');
      expect(acpHarness.connectionInstance?.setSessionConfigOption).not.toHaveBeenCalled();
    });
  });

  describe('getQuota', () => {
    const output = 'Current session: 9% used · resets Oct 30, 11:29pm (UTC)\n';

    describe('usage response', () => {
      const answerWith = (rateLimits: unknown) => `${JSON.stringify({
        type: 'control_response',
        response: { subtype: 'success', request_id: 'usage', response: { subscription_type: 'max', rate_limits_available: true, rate_limits: rateLimits } },
      })}\n`;

      it('should ask the CLI for the structured usage and convert each limit of the plan', async () => {
        const { adapter, runner } = buildAdapter();
        rs.mocked(runner.run).mockResolvedValue({
          exitCode: 0,
          output: `a warning of the CLI\n${answerWith({
            five_hour: { utilization: 20, resets_at: '2026-12-24T18:10:00+00:00' },
            seven_day: { utilization: 120, resets_at: '2026-12-24T19:00:00-03:00' },
            seven_day_opus: { utilization: null, resets_at: null },
            seven_day_sonnet: { utilization: 50, resets_at: null },
            model_scoped: [{ display_name: 'Fable', utilization: 0, resets_at: null }],
            a_field_of_a_later_cli: { anything: true },
          })}`,
        });

        expect(await adapter.getQuota()).toEqual({
          groups: [
            {
              name: 'Claude Code',
              buckets: [
                { id: 'current-session', name: 'Current session', window: '5h', remainingFraction: 0.8, resetTime: '2026-12-24T18:10:00.000Z' },
                { id: 'current-week-all-models', name: 'Current week (all models)', window: '7d', remainingFraction: 0, resetTime: '2026-12-24T22:00:00.000Z' },
                { id: 'current-week-sonnet-only', name: 'Current week (Sonnet only)', window: '7d', remainingFraction: 0.5, resetTime: undefined },
                { id: 'current-week-fable', name: 'Current week (Fable)', window: '7d', remainingFraction: 1, resetTime: undefined },
              ],
            },
          ],
        });
        expect(runner.run).toHaveBeenCalledTimes(1);
        const [command, args, options] = rs.mocked(runner.run).mock.calls[0]!;
        expect(command).toBe('claude');
        expect(args).toEqual(['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose']);
        expect(options?.input?.endsWith('\n')).toBe(true);
        expect(JSON.parse(options!.input!)).toMatchObject({ type: 'control_request', request: { subtype: 'get_usage', skip_behaviors: true } });
      });

      it('should list once a model reported in its own field and among the scoped ones', async () => {
        const { adapter, runner } = buildAdapter();
        const opus = { utilization: 40, resets_at: null };
        rs.mocked(runner.run).mockResolvedValue({
          exitCode: 0,
          output: answerWith({ seven_day_opus: opus, model_scoped: [{ ...opus, display_name: 'Opus' }] }),
        });

        expect((await adapter.getQuota())?.groups[0]?.buckets).toMatchObject([{ id: 'current-week-opus', remainingFraction: 0.6 }]);
      });

      it.each([
        ['the CLI does not know the request', JSON.stringify({ type: 'control_response', response: { subtype: 'error', request_id: 'usage', error: 'Unsupported control request subtype: get_usage' } })],
        ['the CLI does not know the options', 'error: unknown option'],
        ['a limit has another shape', answerWith({ five_hour: { utilization: '20%', resets_at: null } })],
        ['no limit is reported', answerWith({ model_scoped: [] })],
        ['the plan has no limits', answerWith(null)],
      ])('should read the text of /usage when %s', async (_case, response) => {
        const { adapter, runner } = buildAdapter();
        rs.mocked(runner.run).mockResolvedValueOnce({ exitCode: 0, output: response }).mockResolvedValueOnce({ exitCode: 0, output });

        const quota = await adapter.getQuota();

        expect(runner.run).toHaveBeenLastCalledWith('claude', ['-p', '/usage']);
        expect(quota?.groups[0]?.buckets).toMatchObject([{ id: 'current-session', window: '5h', remainingFraction: 0.91 }]);
      });
    });

    describe('usage output', () => {
      const OUTPUT = `You are currently using your subscription to power your Claude Code usage

Current session: 9% used · resets Oct 30, 11:29pm (America/Sao_Paulo)
Current week (all models): 16% used · resets Nov 5, 6:59pm (America/Sao_Paulo)

What's contributing to your usage?
  56%  Start fresh when you switch tasks · run /clear
`;

      beforeEach(() => {
        rs.useFakeTimers();
        rs.setSystemTime(new Date('2026-10-30T20:00:00Z'));
      });

      afterEach(() => {
        rs.useRealTimers();
      });

      const bucketsOf = async (usage: string) => {
        const { adapter, runner } = buildAdapter();
        rs.mocked(runner.run).mockResolvedValue({ exitCode: 0, output: usage });
        return (await adapter.getQuota())?.groups[0]?.buckets;
      };

      it('should parse the session and weekly limits', async () => {
        expect(await bucketsOf(OUTPUT)).toEqual([
          {
            id: 'current-session',
            name: 'Current session',
            window: '5h',
            remainingFraction: 0.91,
            resetTime: '2026-10-31T02:29:00.000Z',
          },
          {
            id: 'current-week-all-models',
            name: 'Current week (all models)',
            window: '7d',
            remainingFraction: 0.84,
            resetTime: '2026-11-05T21:59:00.000Z',
          },
        ]);
      });

      it('should resolve a reset without a date to the next occurrence', async () => {
        const buckets = await bucketsOf('Current session: 50% used · resets 1:05am (America/Sao_Paulo)');

        expect(buckets?.[0]?.resetTime).toBe('2026-10-31T04:05:00.000Z');
      });

      it('should parse dated resets separated by "at"', async () => {
        const buckets = await bucketsOf(
          [
            'Current session: 21% used · resets Dec 3 at 7:29pm (America/Sao_Paulo)',
            'Current week (all models): 100% used · resets Dec 3 at 7pm (America/Sao_Paulo)',
          ].join('\n'),
        );

        expect(buckets).toEqual([
          {
            id: 'current-session',
            name: 'Current session',
            window: '5h',
            remainingFraction: 0.79,
            resetTime: '2026-12-03T22:29:00.000Z',
          },
          {
            id: 'current-week-all-models',
            name: 'Current week (all models)',
            window: '7d',
            remainingFraction: 0,
            resetTime: '2026-12-03T22:00:00.000Z',
          },
        ]);
      });

      it('should ignore the segments it does not know around the reset', async () => {
        const buckets = await bucketsOf(
          [
            'Current session: 19% used · 3h 30m of 5h · resets Dec 24, 3:10pm (America/Sao_Paulo)',
            'Current week (all models): 82% used · resets Dec 24, 7pm (America/Sao_Paulo) · day 7 of 7',
            'Current week (Fable): 0% used (new) · day 7 of 7',
          ].join('\n'),
        );

        expect(buckets).toMatchObject([
          { id: 'current-session', remainingFraction: 0.81, resetTime: '2026-12-24T18:10:00.000Z' },
          { id: 'current-week-all-models', resetTime: '2026-12-24T22:00:00.000Z' },
          { id: 'current-week-fable', remainingFraction: 1, resetTime: undefined },
        ]);
      });

      it('should roll a past date over to the next year', async () => {
        const buckets = await bucketsOf('Current week (Opus): 10% used · resets Jan 2, 12:00pm (UTC)');

        expect(buckets?.[0]).toMatchObject({ window: '7d', resetTime: '2027-01-02T12:00:00.000Z' });
      });

      it('should use a generic window for unknown labels and clamp the fraction', async () => {
        expect((await bucketsOf('Extra usage: 120% used'))?.[0]).toEqual({
          id: 'extra-usage',
          name: 'Extra usage',
          window: 'limit',
          remainingFraction: 0,
          resetTime: undefined,
        });
      });

      it.each([
        'Current session: 5% used · resets sometime soon',
        'Current session: 5% used · resets Foo 3, 1:00pm (UTC)',
        'Current session: 5% used · resets Oct 30, 1:00pm (Not/AZone)',
      ])('should omit resetTime when the reset text cannot be parsed: %s', async (usage) => {
        expect((await bucketsOf(usage))?.[0]?.resetTime).toBeUndefined();
      });

      it('should return undefined when there is no limit line', async () => {
        expect(await bucketsOf('Not logged in')).toBeUndefined();
        expect(await bucketsOf('')).toBeUndefined();
      });
    });

    it('should return undefined on non-zero exit code', async () => {
      const { adapter, runner } = buildAdapter();
      rs.mocked(runner.run).mockResolvedValue({ exitCode: 1, output });

      expect(await adapter.getQuota()).toBeUndefined();
    });

    it('should return undefined when the runner throws', async () => {
      const { adapter, runner } = buildAdapter();
      rs.mocked(runner.run).mockRejectedValue(new Error('boom'));
      expect(await adapter.getQuota()).toBeUndefined();

      rs.mocked(runner.run).mockRejectedValue('x');
      expect(await adapter.getQuota()).toBeUndefined();
    });
  });
});
