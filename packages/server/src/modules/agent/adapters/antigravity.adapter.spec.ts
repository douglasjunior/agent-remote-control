import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core';
import { tmpdir } from 'node:os';

import type { ProcessSpawnOptions } from '../../child-processes/ports/process-runner.port.js';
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

import { AntigravityAdapter } from './antigravity.adapter.js';


rs.mock('node:stream', () => streamMockModule());
rs.mock('@agentclientprotocol/sdk', () => acpSdkMockModule());

function buildAdapter(preferredConfig?: { modelId?: string }) {
  const { runner, spawn } = createProcessRunnerMock();
  return {
    adapter: new AntigravityAdapter(new StubAgentCliResolver({ agy: '/usr/bin/agy' }), runner, preferredConfig),
    spawn,
    runner,
  };
}

function spawnOptions(
  spawn: ReturnType<typeof createProcessRunnerMock>['spawn'],
) {
  return spawn.mock.calls[0]?.[2] as
    | ProcessSpawnOptions
    | undefined;
}

describe('AntigravityAdapter', () => {
  it('should attach an HTTP MCP server to new and loaded sessions when the CLI advertises it', async () => {
    advertiseHttpMcp();

    await expectHttpMcpServerAttached(buildAdapter().adapter);
  });

  beforeEach(() => {
    resetAcpHarness();
  });

  afterEach(() => {
    rs.useRealTimers();
  });

  it('should say that a loaded session keeps the directory it was created in', () => {
    expect(buildAdapter().adapter.keepsSessionDirectory).toBe(true);
  });

  describe('spawnAgentProcess', () => {
    it('should run the native agy ACP server with a worker per session and permissions auto-approved', async () => {
      const { adapter, spawn } = buildAdapter();

      await adapter.connect();

      expect(acpHarness.spawnedProcs).toHaveLength(1);
      expect(spawn).toHaveBeenCalledWith(
        '/usr/bin/agy',
        ['acp', '--process-per-session', '--dangerously-skip-permissions'],
        expect.objectContaining({ stdio: ['pipe', 'pipe', 'pipe'] }),
      );
      expect(acpHarness.connectionInstance?.initialize).toHaveBeenCalledWith({
        protocolVersion: 'mock-protocol-version',
        clientCapabilities: { session: { notices: {} } },
      });
    });

    it('should not start the CLI when Antigravity is not installed', async () => {
      const { runner, spawn } = createProcessRunnerMock();

      await expect(new AntigravityAdapter(new StubAgentCliResolver(), runner).connect()).rejects.toThrow(
        'Antigravity is not installed on this computer. Install it, then press Check again in Settings › Agents.',
      );
      expect(spawn).not.toHaveBeenCalled();
    });

    it('should support preferredConfig when passed', async () => {
      const { adapter } = buildAdapter({ modelId: 'gemini-3.8-flash' });

      await expect(adapter.connect()).resolves.toBeUndefined();
    });

    it('should spawn agy outside the host application directory', async () => {
      const { adapter, spawn } = buildAdapter();

      await adapter.connect();

      expect(spawnOptions(spawn)?.cwd).toBe(tmpdir());
    });
  });

  describe('agent environment', () => {
    it('should ask for the settings the agent CLIs read and add no variable of its own', async () => {
      const { adapter, spawn } = buildAdapter();

      await adapter.connect();

      const options = spawnOptions(spawn);
      expect(options?.settings).toEqual(['AGENT_CLI_CREDENTIAL_STORE', 'CURSOR_API_ENDPOINT']);
      expect(options?.env).toBeUndefined();
    });
  });

  describe('getQuota', () => {
    const payload = JSON.stringify({
      status: 'SUCCESS',
      command: {
        name: 'usage',
        data: {
          groups: [
            {
              name: 'Gemini Models',
              buckets: [
                {
                  id: 'gemini-5h',
                  name: 'Five Hour Limit Remaining',
                  window: '5h',
                  remaining_fraction: 0.5,
                  reset_time: '2026-10-11T23:03:22Z',
                },
              ],
            },
          ],
        },
      },
    });

    it('should run agy /usage and return the parsed quota', async () => {
      const { adapter, runner } = buildAdapter();
      rs.mocked(runner.run).mockResolvedValue({ exitCode: 0, output: payload });

      const quota = await adapter.getQuota();

      expect(runner.run).toHaveBeenCalledWith('agy', [
        '--output-format',
        'json',
        '--print',
        '/usage',
      ]);
      expect(quota?.groups[0]?.buckets[0]).toMatchObject({
        id: 'gemini-5h',
        window: '5h',
        remainingFraction: 0.5,
      });
    });

    describe('usage output', () => {
      const sample = {
        conversation_id: '',
        status: 'SUCCESS',
        response: 'text',
        command: {
          name: 'usage',
          data: {
            description: 'Shared limits',
            groups: [
              {
                name: 'Gemini Models',
                description: 'Gemini Flash, Gemini Pro',
                buckets: [
                  {
                    id: 'gemini-weekly',
                    name: 'Weekly Limit Remaining',
                    description: 'resets soon',
                    window: 'weekly',
                    remaining_fraction: 0.94,
                    reset_time: '2026-10-12T23:32:42Z',
                  },
                  { id: 'bad', name: 'Missing fields' },
                ],
              },
              { description: 'no name' },
              { name: 'No buckets' },
            ],
          },
        },
      };

      const quotaOf = async (output: string) => {
        const { adapter, runner } = buildAdapter();
        rs.mocked(runner.run).mockResolvedValue({ exitCode: 0, output });
        return adapter.getQuota();
      };

      it('should map groups and buckets into the standard quota shape', async () => {
        expect(await quotaOf(JSON.stringify(sample))).toEqual({
          description: 'Shared limits',
          groups: [
            {
              name: 'Gemini Models',
              description: 'Gemini Flash, Gemini Pro',
              buckets: [
                {
                  id: 'gemini-weekly',
                  name: 'Weekly Limit Remaining',
                  description: 'resets soon',
                  window: 'weekly',
                  remainingFraction: 0.94,
                  resetTime: '2026-10-12T23:32:42Z',
                },
              ],
            },
          ],
        });
      });

      it('should ignore log noise around the JSON document', async () => {
        const quota = await quotaOf(`warn: x\n${JSON.stringify(sample)}\ntrailing`);

        expect(quota?.groups).toHaveLength(1);
      });

      it('should return undefined for invalid or unsuccessful payloads', async () => {
        expect(await quotaOf('no json')).toBeUndefined();
        expect(await quotaOf('{ not json }')).toBeUndefined();
        expect(await quotaOf(JSON.stringify({ ...sample, status: 'ERROR' }))).toBeUndefined();
        expect(await quotaOf(JSON.stringify({ status: 'SUCCESS' }))).toBeUndefined();
      });
    });

    it('should return undefined on non-zero exit code', async () => {
      const { adapter, runner } = buildAdapter();
      rs.mocked(runner.run).mockResolvedValue({ exitCode: 1, output: payload });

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
