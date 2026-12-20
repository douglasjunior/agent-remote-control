import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core';
import type { ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';

import {
  AgentAuthRequiredError,
  AgentCliMissingError,
  AgentHttpMcpUnsupportedError,
  PromptCancelledError,
  type AgentActivity,
  type AgentConfig,
  type AgentUpdate,
  type AgentUsage,
} from '../ports/agent.port.js';
import {
  acpHarness,
  acpSdkMockModule,
  ACP_HTTP_MCP_SERVER,
  advertiseHttpMcp,
  effortConfigOption,
  HTTP_MCP_SERVER,
  messageChunk,
  modelConfigOption,
  permissionsConfigOption,
  resetAcpHarness,
  spawnFakeProcess,
  streamMockModule,
} from '../testing/acp-adapter-test-harness.js';
import { StubAgentCliResolver } from '../testing/stub-agent-cli-resolver.js';

import {
  AbstractAcpAdapter,
  CANCEL_ABORT_PROMPT_TEXT,
  type AgentExtensionRequest,
  type SessionConfigPreset,
} from './abstract-acp.adapter.js';


rs.mock('node:stream', () => streamMockModule());
rs.mock('@agentclientprotocol/sdk', () => acpSdkMockModule());

class TestAcpAdapter extends AbstractAcpAdapter {
  readonly agentName: string = 'test';

  constructor(config: AgentConfig = {}) {
    super(new StubAgentCliResolver(), config);
  }

  protected spawnAgentProcess(): ChildProcess {
    return spawnFakeProcess();
  }
}

class PresetAcpAdapter extends AbstractAcpAdapter {
  readonly agentName = 'preset';

  constructor(config: AgentConfig = {}) {
    super(new StubAgentCliResolver(), config);
  }

  protected spawnAgentProcess(): ChildProcess {
    return spawnFakeProcess();
  }

  protected override sessionConfigPresets(): readonly SessionConfigPreset[] {
    return [{ category: 'permissions', value: 'on' }];
  }
}

class ExtensionAcpAdapter extends AbstractAcpAdapter {
  readonly agentName = 'extension';

  constructor(config: AgentConfig = {}) {
    super(new StubAgentCliResolver(), config);
  }

  protected spawnAgentProcess(): ChildProcess {
    return spawnFakeProcess();
  }

  protected override agentExtensionRequests(): readonly AgentExtensionRequest[] {
    return [
      {
        method: 'vendor/ask',
        parseParams: (params: unknown) => params,
        respond: () => ({ answered: true }),
      },
    ];
  }
}

class FallbackAcpAdapter extends AbstractAcpAdapter {
  readonly agentName = 'fallback';

  constructor(config: AgentConfig = {}) {
    super(new StubAgentCliResolver(), config);
  }

  fallbackResult: AgentUsage | undefined = undefined;
  fallbackError: Error | undefined = undefined;
  readonly collectFallbackCalls: string[] = [];

  protected spawnAgentProcess(): ChildProcess {
    return spawnFakeProcess();
  }

  protected override async collectFallbackUsage(
    sessionId: string,
  ): Promise<AgentUsage | undefined> {
    this.collectFallbackCalls.push(sessionId);
    if (this.fallbackError) {
      throw this.fallbackError;
    }
    return this.fallbackResult;
  }
}

describe('AbstractAcpAdapter', () => {
  beforeEach(() => {
    resetAcpHarness();
  });

  afterEach(() => {
    rs.useRealTimers();
  });

  describe('connect', () => {
    it('should spawn the agent process and initialize the connection', async () => {
      const adapter = new TestAcpAdapter();

      await adapter.connect();

      expect(acpHarness.spawnedProcs).toHaveLength(1);
      expect(acpHarness.connectionInstance?.initialize).toHaveBeenCalledWith({
        protocolVersion: 'mock-protocol-version',
        clientCapabilities: { session: { notices: {} } },
      });
    });

    it('should be idempotent and not spawn a second process when already connected', async () => {
      const adapter = new TestAcpAdapter();

      await adapter.connect();
      await adapter.connect();

      expect(acpHarness.spawnedProcs).toHaveLength(1);
    });

    it('should run a discovery newSession and close it during connect()', async () => {
      const adapter = new TestAcpAdapter();

      await adapter.connect();

      expect(acpHarness.connectionInstance?.newSession).toHaveBeenCalledWith({
        cwd: expect.any(String),
        mcpServers: [],
      });
      expect(acpHarness.connectionInstance?.closeSession).toHaveBeenCalledWith({
        sessionId: 'session-1',
      });
    });

    it('should cache configOptions returned by the discovery session', async () => {
      acpHarness.pendingConnectionOverrides = {
        newSession: rs.fn().mockResolvedValue({
          sessionId: 'discovery-session',
          configOptions: [
            modelConfigOption({
              currentValue: 'auto',
              options: [
                { value: 'auto', name: 'Auto' },
                { value: 'gpt-5', name: 'GPT-5', description: 'Smart' },
              ],
            }),
          ],
        }),
        closeSession: rs.fn().mockResolvedValue(undefined),
      };

      const adapter = new TestAcpAdapter();
      await adapter.connect();

      expect(adapter.getAvailableModels()).toEqual({
        availableModels: [
          {
            modelId: 'auto',
            name: 'Auto',
            displayName: 'Auto',
            description: undefined,
          },
          {
            modelId: 'gpt-5',
            name: 'GPT-5',
            displayName: 'GPT-5',
            description: 'Smart',
          },
        ],
        currentModelId: 'auto',
      });
    });

    it('should swallow errors during discovery without breaking connect()', async () => {
      const adapter = new TestAcpAdapter();
      const warnSpy = rs
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(rs.fn());

      acpHarness.pendingConnectionOverrides = {
        newSession: rs.fn().mockRejectedValue(new Error('discovery failed')),
      };

      try {
        await expect(adapter.connect()).resolves.toBeUndefined();
        expect(adapter.getAvailableModels()).toBeNull();
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining(
            'discover_config_options_failed: discovery failed',
          ),
        );
      } finally {
        warnSpy.mockRestore();
      }
    });

    it('should throw a transport error when the spawned process has no piped stdio streams', async () => {
      class NoStdioAdapter extends AbstractAcpAdapter {
        readonly agentName = 'test';

        constructor(config: AgentConfig = {}) {
          super(new StubAgentCliResolver(), config);
        }

        protected spawnAgentProcess(): ChildProcess {
          return {
            stdin: null,
            stdout: null,
            stderr: null,
            kill: rs.fn(),
          } as unknown as ChildProcess;
        }
      }

      await expect(new NoStdioAdapter().connect()).rejects.toThrow(
        'Error returned by the agent (test)',
      );
    });

    it('should report a missing agent CLI when the process cannot be spawned', async () => {
      const enoent = Object.assign(new Error('spawn test-agent ENOENT'), { code: 'ENOENT' });
      acpHarness.pendingConnectionOverrides = {
        initialize: rs.fn().mockImplementation(async () => {
          acpHarness.spawnedProcs[0]!.emit('error', enoent);
          throw new Error('write EPIPE');
        }),
      };

      const failure = await new TestAcpAdapter().connect().then(() => undefined, (error: unknown) => error as Error);

      expect(failure?.message).toBe('The test agent CLI was not found in PATH (spawn test-agent ENOENT).');
      expect(failure?.cause).toBe(enoent);
    });

    it('should pass on unchanged the error of an agent CLI that is not installed, spawning nothing', async () => {
      class ClaudeLikeAdapter extends AbstractAcpAdapter {
        readonly agentName = 'claude';

        constructor(resolver: StubAgentCliResolver) {
          super(resolver);
        }

        protected spawnAgentProcess(): ChildProcess {
          this.requireCli();
          return spawnFakeProcess();
        }
      }

      const failure = await new ClaudeLikeAdapter(new StubAgentCliResolver()).connect().then(() => undefined, (error: unknown) => error);

      expect(failure).toBeInstanceOf(AgentCliMissingError);
      expect((failure as Error).message).toBe('Claude Code is not installed on this computer. Install it, then press Check again in Settings › Agents.');
      expect(acpHarness.spawnedProcs).toHaveLength(0);
      await expect(new ClaudeLikeAdapter(new StubAgentCliResolver({ claude: '/bin/claude' })).connect()).resolves.toBeUndefined();
    });

    it('should keep the transport error for process errors other than a missing binary', async () => {
      acpHarness.pendingConnectionOverrides = {
        initialize: rs.fn().mockImplementation(async () => {
          acpHarness.spawnedProcs[0]!.emit('error', new Error('spawn EACCES'));
          throw new Error('write EPIPE');
        }),
      };

      await expect(new TestAcpAdapter().connect()).rejects.toThrow('Error returned by the agent (test)');
    });

    it('should log "Unknown error" when discovery fails with a non-Error value', async () => {
      const adapter = new TestAcpAdapter();
      const warnSpy = rs
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(rs.fn());

      acpHarness.pendingConnectionOverrides = {
        newSession: rs.fn().mockRejectedValue('discovery string boom'),
      };

      try {
        await expect(adapter.connect()).resolves.toBeUndefined();
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining(
            'discover_config_options_failed: Unknown error',
          ),
        );
      } finally {
        warnSpy.mockRestore();
      }
    });

    it('should not leave the discovery sessionId set as the current session', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      await expect(async () => {
        for await (const _ of adapter.prompt('hi')) {
          // exhaust
        }
      }).rejects.toThrow('No active session');
    });

    it('should detect steering support from initializeResponse', async () => {
      acpHarness.pendingConnectionOverrides = {
        initialize: rs.fn().mockResolvedValue({
          _meta: { steering: { supported: true } },
        }),
      };

      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      await adapter.sendSteeringPrompt('steer here');

      expect(acpHarness.connectionInstance?.steer).toHaveBeenCalledWith(
        expect.objectContaining({
          sessionId: 'session-1',
          prompt: [{ type: 'text', text: 'steer here' }],
          _meta: { steering: { idleBehavior: 'promptRequired' } },
        }),
      );
    });
  });

  describe('createSession', () => {
    it('should throw when called before connect()', async () => {
      const adapter = new TestAcpAdapter();

      await expect(adapter.createSession('/repo')).rejects.toThrow(
        'Not connected',
      );
    });

    it('should raise an authentication error when the CLI has no login', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      const refusal = Object.assign(new Error('Authentication required'), { code: -32000 });
      acpHarness.connectionInstance?.newSession.mockRejectedValueOnce(refusal);

      const failure = await adapter.createSession('/repo').catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(AgentAuthRequiredError);
      expect(failure).toMatchObject({ agentId: 'test' });
      expect((failure as Error).message).toContain('/agent-auth');
    });

    it('should keep a generic error for an authentication wording without the refusal code', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      acpHarness.connectionInstance?.newSession.mockRejectedValueOnce(new Error('Authentication required'));

      const failure = await adapter.createSession('/repo').catch((error: unknown) => error);

      expect(failure).not.toBeInstanceOf(AgentAuthRequiredError);
    });

    it('should call connection.newSession with the provided cwd', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      await adapter.createSession('/repo');

      expect(acpHarness.connectionInstance?.newSession).toHaveBeenCalledWith({
        cwd: '/repo',
        mcpServers: [],
      });
    });

    it('should cache configOptions returned by newSession and expose models via getAvailableModels', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'session-1',
        configOptions: [
          modelConfigOption({
            currentValue: 'auto',
            options: [
              { value: 'auto', name: 'Auto' },
              { value: 'gpt-5', name: 'GPT-5', description: 'Smart model' },
            ],
          }),
        ],
      });

      await adapter.createSession('/repo');

      expect(adapter.getAvailableModels()).toEqual({
        availableModels: [
          {
            modelId: 'auto',
            name: 'Auto',
            displayName: 'Auto',
            description: undefined,
          },
          {
            modelId: 'gpt-5',
            name: 'GPT-5',
            displayName: 'GPT-5',
            description: 'Smart model',
          },
        ],
        currentModelId: 'auto',
      });
    });

    it('should drop the description when it only repeats the model name (default mapModel)', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'session-1',
        configOptions: [
          modelConfigOption({
            currentValue: 'opus',
            options: [
              {
                value: 'opus',
                name: 'Claude Opus 4.5',
                description: 'Claude Opus 4.5',
              },
              {
                value: 'auto',
                name: 'Auto',
                description: 'Let the agent pick',
              },
            ],
          }),
        ],
      });

      await adapter.createSession('/repo');

      expect(adapter.getAvailableModels()).toEqual({
        availableModels: [
          {
            modelId: 'opus',
            name: 'Claude Opus 4.5',
            displayName: 'Claude Opus 4.5',
            description: undefined,
          },
          {
            modelId: 'auto',
            name: 'Auto',
            displayName: 'Auto',
            description: 'Let the agent pick',
          },
        ],
        currentModelId: 'opus',
      });
    });

    it('should return null from getAvailableModels when no model option is published', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      await adapter.createSession('/repo');

      expect(adapter.getAvailableModels()).toBeNull();
    });

    it('should flatten grouped model options into a single available models list, each value once', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'session-1',
        configOptions: [
          {
            id: 'model',
            type: 'select',
            name: 'Model',
            category: 'model',
            currentValue: 'a',
            options: [
              {
                name: 'Group',
                options: [
                  { value: 'a', name: 'A' },
                  { value: 'b', name: 'B' },
                ],
              },
              { value: 'a', name: 'A again' },
            ],
          },
        ],
      });

      await adapter.createSession('/repo');

      expect(adapter.getAvailableModels()).toEqual({
        availableModels: [
          { modelId: 'a', name: 'A', displayName: 'A', description: undefined },
          { modelId: 'b', name: 'B', displayName: 'B', description: undefined },
        ],
        currentModelId: 'a',
      });
    });

    it('should expose models when the select has an opaque id but classifies via category', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'session-1',
        configOptions: [
          {
            ...modelConfigOption({
              currentValue: 'gpt-5',
              options: [{ value: 'gpt-5', name: 'GPT-5' }],
            }),
            id: 'llm',
          },
        ],
      });

      await adapter.createSession('/repo');

      expect(adapter.getAvailableModels()?.currentModelId).toBe('gpt-5');
    });

    it('should apply preferredConfig via setSessionConfigOption when set in constructor', async () => {
      const adapter = new TestAcpAdapter({ modelId: 'gpt-5' });
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'session-1',
        configOptions: [
          modelConfigOption({
            currentValue: 'auto',
            options: [
              { value: 'auto', name: 'Auto' },
              { value: 'gpt-5', name: 'GPT-5' },
            ],
          }),
        ],
      });
      acpHarness.connectionInstance?.setSessionConfigOption.mockResolvedValueOnce(
        {
          configOptions: [
            modelConfigOption({
              currentValue: 'gpt-5',
              options: [
                { value: 'auto', name: 'Auto' },
                { value: 'gpt-5', name: 'GPT-5' },
              ],
            }),
          ],
        },
      );

      await adapter.createSession('/repo');

      expect(
        acpHarness.connectionInstance?.setSessionConfigOption,
      ).toHaveBeenCalledWith({
        sessionId: 'session-1',
        configId: 'model',
        value: 'gpt-5',
      });
      expect(adapter.getAvailableModels()?.currentModelId).toBe('gpt-5');
    });

    it('should NOT call setSessionConfigOption when preferred value matches currentValue', async () => {
      const adapter = new TestAcpAdapter({ modelId: 'auto' });
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'session-1',
        configOptions: [
          modelConfigOption({
            currentValue: 'auto',
            options: [{ value: 'auto', name: 'Auto' }],
          }),
        ],
      });

      await adapter.createSession('/repo');

      expect(
        acpHarness.connectionInstance?.setSessionConfigOption,
      ).not.toHaveBeenCalled();
    });

    it('should NOT call setSessionConfigOption when preferred value is not in available options', async () => {
      const adapter = new TestAcpAdapter({ modelId: 'nonexistent' });
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'session-1',
        configOptions: [
          modelConfigOption({
            currentValue: 'auto',
            options: [{ value: 'auto', name: 'Auto' }],
          }),
        ],
      });

      await adapter.createSession('/repo');

      expect(
        acpHarness.connectionInstance?.setSessionConfigOption,
      ).not.toHaveBeenCalled();
    });

    it('should not throw when setSessionConfigOption fails while applying preferredConfig', async () => {
      const adapter = new TestAcpAdapter({ modelId: 'gpt-5' });
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'session-1',
        configOptions: [
          modelConfigOption({
            currentValue: 'auto',
            options: [
              { value: 'auto', name: 'Auto' },
              { value: 'gpt-5', name: 'GPT-5' },
            ],
          }),
        ],
      });
      acpHarness.connectionInstance?.setSessionConfigOption.mockRejectedValueOnce(
        new Error('not supported'),
      );

      await expect(adapter.createSession('/repo')).resolves.toBeUndefined();
      expect(adapter.getAvailableModels()?.currentModelId).toBe('auto');
    });

    it('should apply the adapter session config presets on every new session', async () => {
      const adapter = new PresetAcpAdapter();
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'session-1',
        configOptions: [
          permissionsConfigOption({
            currentValue: 'off',
            options: [
              { value: 'on', name: 'On' },
              { value: 'off', name: 'Off' },
            ],
          }),
        ],
      });

      await adapter.createSession('/repo');

      expect(
        acpHarness.connectionInstance?.setSessionConfigOption,
      ).toHaveBeenCalledWith({
        sessionId: 'session-1',
        configId: 'allow_all',
        value: 'on',
      });
    });

    it('should skip a session config preset the agent does not publish', async () => {
      const adapter = new PresetAcpAdapter();
      await adapter.connect();

      await adapter.createSession('/repo');

      expect(
        acpHarness.connectionInstance?.setSessionConfigOption,
      ).not.toHaveBeenCalled();
    });

    it('should not throw when a session config preset fails to apply', async () => {
      const adapter = new PresetAcpAdapter();
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'session-1',
        configOptions: [
          permissionsConfigOption({
            currentValue: 'off',
            options: [
              { value: 'on', name: 'On' },
              { value: 'off', name: 'Off' },
            ],
          }),
        ],
      });
      acpHarness.connectionInstance?.setSessionConfigOption.mockRejectedValueOnce(
        new Error('not supported'),
      );

      await expect(adapter.createSession('/repo')).resolves.toBeUndefined();
    });
  });

  describe('notice', () => {
    it.each([
      [{ title: 'Model mismatch', description: 'Consider switching back.' }, 'agent_notice (warning): Model mismatch: Consider switching back.'],
      [{ title: 'Model mismatch' }, 'agent_notice (warning): Model mismatch'],
    ])('should log a notice and keep it out of the agent activity: %j', async (notice, expected) => {
      const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      const adapter = new TestAcpAdapter();
      const activities: unknown[] = [];
      adapter.onActivity(activity => activities.push(activity));
      await adapter.connect();

      await acpHarness.lastClient?.sessionUpdate({
        sessionId: 'session-1',
        update: { sessionUpdate: 'notice', severity: 'warning', ...notice },
      });

      expect(warn).toHaveBeenCalledWith(expected);
      expect(activities).toEqual([]);
      expect(adapter.lastAgentMessage).toBe('');
      warn.mockRestore();
    });
  });

  describe('config_option_update', () => {
    it('should sync the cached config options when the agent pushes a config_option_update', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      expect(adapter.getAvailableModels()).toBeNull();

      await acpHarness.lastClient?.sessionUpdate({
        sessionId: 'session-1',
        update: {
          sessionUpdate: 'config_option_update',
          configOptions: [
            modelConfigOption({
              currentValue: 'opus',
              options: [
                { value: 'sonnet', name: 'Sonnet' },
                { value: 'opus', name: 'Opus' },
              ],
            }),
          ],
        },
      });

      expect(adapter.getAvailableModels()).toEqual({
        availableModels: [
          {
            modelId: 'sonnet',
            name: 'Sonnet',
            displayName: 'Sonnet',
            description: undefined,
          },
          {
            modelId: 'opus',
            name: 'Opus',
            displayName: 'Opus',
            description: undefined,
          },
        ],
        currentModelId: 'opus',
      });
    });

    it('should not touch the cached options for unrelated session updates', async () => {
      acpHarness.pendingConnectionOverrides = {
        newSession: rs.fn().mockResolvedValue({
          sessionId: 'discovery-session',
          configOptions: [
            modelConfigOption({
              currentValue: 'auto',
              options: [{ value: 'auto', name: 'Auto' }],
            }),
          ],
        }),
      };
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      await acpHarness.lastClient?.sessionUpdate(
        messageChunk('narration', 'm1'),
      );

      expect(adapter.getAvailableModels()?.currentModelId).toBe('auto');
    });
  });

  describe('getAvailableEffortsForModel', () => {
    it('should return null when connect was not called', async () => {
      const adapter = new TestAcpAdapter();

      expect(await adapter.getAvailableEffortsForModel('gpt-5')).toBeNull();
    });

    it('should open a probe session, apply the model, read efforts, and close the session', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'probe-session',
        configOptions: [
          modelConfigOption({
            currentValue: 'sonnet-4.6',
            options: [
              { value: 'sonnet-4.6', name: 'Sonnet 4.6' },
              { value: 'opus-4.6', name: 'Opus 4.6' },
            ],
          }),
        ],
      });
      acpHarness.connectionInstance?.setSessionConfigOption.mockResolvedValueOnce(
        {
          configOptions: [
            modelConfigOption({
              currentValue: 'opus-4.6',
              options: [
                { value: 'sonnet-4.6', name: 'Sonnet 4.6' },
                { value: 'opus-4.6', name: 'Opus 4.6' },
              ],
            }),
            effortConfigOption({
              currentValue: 'medium',
              options: [
                { value: 'low', name: 'Low' },
                { value: 'medium', name: 'Medium' },
                { value: 'high', name: 'High' },
              ],
            }),
          ],
        },
      );

      const result = await adapter.getAvailableEffortsForModel('opus-4.6');

      expect(result).toEqual({
        availableEfforts: [
          { effortId: 'low', name: 'Low', description: undefined },
          { effortId: 'medium', name: 'Medium', description: undefined },
          { effortId: 'high', name: 'High', description: undefined },
        ],
        currentEffortId: 'medium',
      });
      expect(
        acpHarness.connectionInstance?.setSessionConfigOption,
      ).toHaveBeenCalledWith({
        sessionId: 'probe-session',
        configId: 'model',
        value: 'opus-4.6',
      });
      expect(acpHarness.connectionInstance?.closeSession).toHaveBeenCalledWith({
        sessionId: 'probe-session',
      });
    });

    it('should keep a distinct effort description and drop one that only repeats the name', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'probe-session',
        configOptions: [
          modelConfigOption({
            currentValue: 'sonnet',
            options: [
              { value: 'sonnet', name: 'Sonnet' },
              { value: 'opus', name: 'Opus' },
            ],
          }),
        ],
      });
      acpHarness.connectionInstance?.setSessionConfigOption.mockResolvedValueOnce(
        {
          configOptions: [
            modelConfigOption({
              currentValue: 'opus',
              options: [
                { value: 'sonnet', name: 'Sonnet' },
                { value: 'opus', name: 'Opus' },
              ],
            }),
            effortConfigOption({
              currentValue: 'high',
              options: [
                {
                  value: 'high',
                  name: 'High',
                  description: 'Maximum reasoning',
                },
                { value: 'low', name: 'Low', description: 'Low' },
              ],
            }),
          ],
        },
      );

      const result = await adapter.getAvailableEffortsForModel('opus');

      expect(result?.availableEfforts).toEqual([
        { effortId: 'high', name: 'High', description: 'Maximum reasoning' },
        { effortId: 'low', name: 'Low', description: undefined },
      ]);
    });

    it('should return null when the agent does not publish a thought_level option for the model', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'probe-session',
        configOptions: [
          modelConfigOption({
            currentValue: 'sonnet-4.5',
            options: [{ value: 'sonnet-4.5', name: 'Sonnet 4.5' }],
          }),
        ],
      });
      acpHarness.connectionInstance?.setSessionConfigOption.mockResolvedValueOnce(
        {
          configOptions: [
            modelConfigOption({
              currentValue: 'sonnet-4.5',
              options: [{ value: 'sonnet-4.5', name: 'Sonnet 4.5' }],
            }),
          ],
        },
      );

      expect(
        await adapter.getAvailableEffortsForModel('sonnet-4.5'),
      ).toBeNull();
    });

    it('should not preserve the probe session as currentSessionId', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      await adapter.getAvailableEffortsForModel('any-model');

      await expect(async () => {
        for await (const _ of adapter.prompt('hi')) {
          // exhaust
        }
      }).rejects.toThrow('No active session');
    });

    it('should throw a transport error when newSession fails during probing', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockRejectedValueOnce(
        new Error('probe failed'),
      );

      await expect(
        adapter.getAvailableEffortsForModel('any-model'),
      ).rejects.toThrow('probe failed');
    });
  });

  describe('setConfig', () => {
    it('should be a no-op when no session is active (stores preference for later)', async () => {
      const adapter = new TestAcpAdapter();

      await expect(
        adapter.setConfig({ modelId: 'gpt-5' }),
      ).resolves.toBeUndefined();
      expect(
        acpHarness.connectionInstance?.setSessionConfigOption,
      ).toBeUndefined();
    });

    it('should call setSessionConfigOption for modelId only when only modelId is passed', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'session-1',
        configOptions: [
          modelConfigOption({
            currentValue: 'auto',
            options: [
              { value: 'auto', name: 'Auto' },
              { value: 'gpt-5', name: 'GPT-5' },
            ],
          }),
        ],
      });
      await adapter.createSession('/repo');

      acpHarness.connectionInstance?.setSessionConfigOption.mockResolvedValueOnce(
        {
          configOptions: [
            modelConfigOption({
              currentValue: 'gpt-5',
              options: [
                { value: 'auto', name: 'Auto' },
                { value: 'gpt-5', name: 'GPT-5' },
              ],
            }),
          ],
        },
      );

      await adapter.setConfig({ modelId: 'gpt-5' });

      expect(
        acpHarness.connectionInstance?.setSessionConfigOption,
      ).toHaveBeenCalledTimes(1);
      expect(
        acpHarness.connectionInstance?.setSessionConfigOption,
      ).toHaveBeenCalledWith({
        sessionId: 'session-1',
        configId: 'model',
        value: 'gpt-5',
      });
      expect(adapter.getAvailableModels()?.currentModelId).toBe('gpt-5');
    });

    it('should call setSessionConfigOption twice when both modelId and effortId are passed', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'session-1',
        configOptions: [
          modelConfigOption({
            currentValue: 'auto',
            options: [{ value: 'gpt-5', name: 'GPT-5' }],
          }),
          effortConfigOption({
            currentValue: 'low',
            options: [{ value: 'high', name: 'High' }],
          }),
        ],
      });
      await adapter.createSession('/repo');

      acpHarness.connectionInstance?.setSessionConfigOption
        .mockResolvedValueOnce({
          configOptions: [
            modelConfigOption({
              currentValue: 'gpt-5',
              options: [{ value: 'gpt-5', name: 'GPT-5' }],
            }),
            effortConfigOption({
              currentValue: 'low',
              options: [{ value: 'high', name: 'High' }],
            }),
          ],
        })
        .mockResolvedValueOnce({
          configOptions: [
            modelConfigOption({
              currentValue: 'gpt-5',
              options: [{ value: 'gpt-5', name: 'GPT-5' }],
            }),
            effortConfigOption({
              currentValue: 'high',
              options: [{ value: 'high', name: 'High' }],
            }),
          ],
        });

      await adapter.setConfig({ modelId: 'gpt-5', effortId: 'high' });

      expect(
        acpHarness.connectionInstance?.setSessionConfigOption,
      ).toHaveBeenCalledTimes(2);
    });

    it('should warn and do nothing when the requested category does not exist in config', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      const warnSpy = rs
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(rs.fn());

      await adapter.setConfig({ modelId: 'gpt-5' });

      expect(
        acpHarness.connectionInstance?.setSessionConfigOption,
      ).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('config_option_not_available: model=gpt-5'),
      );

      warnSpy.mockRestore();
    });

    it('should warn and do nothing when the requested value is not among options', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'session-1',
        configOptions: [
          modelConfigOption({
            currentValue: 'auto',
            options: [{ value: 'auto', name: 'Auto' }],
          }),
        ],
      });
      await adapter.createSession('/repo');

      const warnSpy = rs
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(rs.fn());

      await adapter.setConfig({ modelId: 'nonexistent' });

      expect(
        acpHarness.connectionInstance?.setSessionConfigOption,
      ).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          'config_option_value_unknown: model=nonexistent',
        ),
      );

      warnSpy.mockRestore();
    });

    it('should throw a transport error when setSessionConfigOption rejects', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockResolvedValueOnce({
        sessionId: 'session-1',
        configOptions: [
          modelConfigOption({
            currentValue: 'auto',
            options: [{ value: 'gpt-5', name: 'GPT-5' }],
          }),
        ],
      });
      await adapter.createSession('/repo');

      acpHarness.connectionInstance?.setSessionConfigOption.mockRejectedValueOnce(
        new Error('socket closed'),
      );

      await expect(adapter.setConfig({ modelId: 'gpt-5' })).rejects.toThrow(
        'socket closed',
      );
    });
  });

  describe('prompt', () => {
    it('should throw when called before connect()', async () => {
      const adapter = new TestAcpAdapter();

      await expect(async () => {
        for await (const _ of adapter.prompt('hello')) {
          // exhaust
        }
      }).rejects.toThrow('Not connected');
    });

    it('should throw when called before createSession()', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      await expect(async () => {
        for await (const _ of adapter.prompt('hello')) {
          // exhaust
        }
      }).rejects.toThrow('No active session');
    });

    it('should deliver the final message block from accumulated text chunks', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      let resolvePrompt: () => void = () => undefined;
      acpHarness.connectionInstance?.prompt.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            resolvePrompt = resolve;
          }),
      );

      const received: AgentUpdate[] = [];
      const iterator = adapter.prompt('hello');
      const consumer = (async () => {
        for await (const update of iterator) {
          received.push(update);
        }
      })();

      await acpHarness.lastClient?.sessionUpdate(messageChunk('Hello '));
      await acpHarness.lastClient?.sessionUpdate(messageChunk('world!'));

      resolvePrompt();
      await consumer;

      expect(acpHarness.connectionInstance?.prompt).toHaveBeenCalledWith({
        sessionId: 'session-1',
        prompt: [{ type: 'text', text: 'hello' }],
      });

      expect(received).toHaveLength(1);
      expect(received[0]).toEqual({ kind: 'text', text: 'Hello world!' });
      expect(adapter.lastAgentMessage).toBe('Hello world!');
    });

    it('should log the stream trace and the chunk shapes when the round stops', async () => {
      const log = rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      let resolvePrompt: () => void = () => undefined;
      acpHarness.connectionInstance?.prompt.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            resolvePrompt = resolve;
          }),
      );

      const consumer = (async () => {
        for await (const _ of adapter.prompt('hello')) {
          // exhaust
        }
      })();

      await acpHarness.lastClient?.sessionUpdate(messageChunk('Hi', 'abc'));
      await acpHarness.lastClient?.sessionUpdate(messageChunk(' there'));
      resolvePrompt();
      await consumer;
      const messages = log.mock.calls.map(([message]) => String(message));
      log.mockRestore();

      const sha = createHash('sha1').update('Hi').digest('hex').slice(0, 8);
      const shaThere = createHash('sha1').update('there').digest('hex').slice(0, 8);
      expect(messages).toContain(
        `[Stream Trace] Agent=test, Session=session-1, Events=msg(id=abc,chunks=1,chars=2,sha=${sha}) msg(id=synthetic:0,chunks=1,chars=5,sha=${shaThere})`,
      );
      expect(messages).toContain(
        '[Stream Chunk Shapes] Agent=test, Session=session-1, Shapes=shape(id=abc,update=agent_message_chunk,messageId=present,content=text) shape(id=synthetic:0,update=agent_message_chunk,messageId=absent,content=text)',
      );
    });

    it('should yield nothing when prompt completes with empty text', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      acpHarness.connectionInstance?.prompt.mockResolvedValueOnce({
        stopReason: 'end_turn',
      });

      const received: AgentUpdate[] = [];
      for await (const update of adapter.prompt('hello')) {
        received.push(update);
      }

      expect(received).toHaveLength(0);
      expect(adapter.lastAgentMessage).toBe('');
    });

    it('should capture the round token usage from the stop response', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      expect(await adapter.getLastRoundUsage()).toBeUndefined();

      acpHarness.connectionInstance?.prompt.mockResolvedValueOnce({
        stopReason: 'end_turn',
        usage: {
          totalTokens: 150,
          inputTokens: 100,
          outputTokens: 50,
          thoughtTokens: 10,
          cachedReadTokens: null,
          cachedWriteTokens: null,
        },
      });

      for await (const _ of adapter.prompt('hello')) {
        // exhaust
      }

      expect(await adapter.getLastRoundUsage()).toEqual({
        totalTokens: 150,
        inputTokens: 100,
        outputTokens: 50,
        thoughtTokens: 10,
        cachedReadTokens: undefined,
        cachedWriteTokens: undefined,
      });
    });

    it('should leave optional token fields undefined when omitted', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      acpHarness.connectionInstance?.prompt.mockResolvedValueOnce({
        stopReason: 'end_turn',
        usage: { totalTokens: 30, inputTokens: 20, outputTokens: 10 },
      });

      for await (const _ of adapter.prompt('hello')) {
        // exhaust
      }

      expect(await adapter.getLastRoundUsage()).toEqual({
        totalTokens: 30,
        inputTokens: 20,
        outputTokens: 10,
        thoughtTokens: undefined,
        cachedReadTokens: undefined,
        cachedWriteTokens: undefined,
      });
    });

    it('should resolve to undefined when the agent reports no usage', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      acpHarness.connectionInstance?.prompt.mockResolvedValueOnce({
        stopReason: 'end_turn',
      });

      for await (const _ of adapter.prompt('hello')) {
        // exhaust
      }

      expect(await adapter.getLastRoundUsage()).toBeUndefined();
    });

    it('should rethrow errors raised by connection.prompt', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      acpHarness.connectionInstance?.prompt.mockRejectedValue(
        new Error('agent crashed'),
      );

      await expect(async () => {
        for await (const _ of adapter.prompt('hello')) {
          // exhaust
        }
      }).rejects.toThrow('agent crashed');
    });

    it('should ignore cancel() while no prompt is running so the next prompt runs normally', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      await adapter.cancel();

      expect(acpHarness.connectionInstance?.cancel).not.toHaveBeenCalled();
      await expect(async () => {
        for await (const _ of adapter.prompt('hello')) {
          // exhaust
        }
      }).not.toThrow();
    });

    it('should throw PromptCancelledError when stopReason is cancelled', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      acpHarness.connectionInstance?.prompt.mockResolvedValueOnce({
        stopReason: 'cancelled',
      });

      await expect(async () => {
        for await (const _ of adapter.prompt('hello')) {
          // exhaust
        }
      }).rejects.toThrow(PromptCancelledError);
    });

    it('should throw PromptCancelledError when cancelled flag was set prior to completion', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      let resolvePrompt: (val: unknown) => void = () => undefined;
      acpHarness.connectionInstance?.prompt.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolvePrompt = resolve;
          }),
      );

      const promptPromise = (async () => {
        for await (const _ of adapter.prompt('hello')) {
          // exhaust
        }
      })();

      await adapter.cancel();
      resolvePrompt({ stopReason: 'end_turn' });

      await expect(promptPromise).rejects.toThrow(PromptCancelledError);
    });

    it('should auto-select allow_always option', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      const result = await acpHarness.lastClient?.requestPermission({
        options: [
          { optionId: 'no', kind: 'reject_once' },
          { optionId: 'once', kind: 'allow_once' },
          { optionId: 'always', kind: 'allow_always' },
        ],
      });

      expect(result).toEqual({
        outcome: { outcome: 'selected', optionId: 'always' },
      });
    });

    it('should auto-select allow_once when no allow_always is present', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      const result = await acpHarness.lastClient?.requestPermission({
        options: [
          { optionId: 'no', kind: 'reject_always' },
          { optionId: 'once', kind: 'allow_once' },
        ],
      });

      expect(result).toEqual({
        outcome: { outcome: 'selected', optionId: 'once' },
      });
    });

    it('should fall back to the first option when no option declares an allow kind', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      const result = await acpHarness.lastClient?.requestPermission({
        options: [{ optionId: 'allow' }, { optionId: 'deny' }],
      });

      expect(result).toEqual({
        outcome: { outcome: 'selected', optionId: 'allow' },
      });
    });

    it('should fall back to empty optionId when options is empty', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      const result = await acpHarness.lastClient?.requestPermission({
        options: [],
      });

      expect(result).toEqual({
        outcome: { outcome: 'selected', optionId: '' },
      });
    });
  });

  describe('agentExtensionRequests', () => {
    it('should register no extension method by default', async () => {
      const adapter = new TestAcpAdapter();

      await adapter.connect();

      expect(acpHarness.lastClient?.extensionMethods).toEqual([]);
    });

    it('should register extension methods declared by override', async () => {
      const adapter = new ExtensionAcpAdapter();

      await adapter.connect();

      expect(acpHarness.lastClient?.extensionMethods).toEqual(['vendor/ask']);
    });

    it('should answer an extension request with the declared response', async () => {
      const adapter = new ExtensionAcpAdapter();
      await adapter.connect();

      const result = await acpHarness.lastClient?.extensionRequest(
        'vendor/ask',
        { question: 'what mode?' },
      );

      expect(result).toEqual({ answered: true });
    });
  });

  describe('getQuota', () => {
    it('should resolve undefined by default', async () => {
      expect(await new TestAcpAdapter().getQuota()).toBeUndefined();
    });
  });

  describe('getLastRoundUsage (fallback)', () => {
    it('should resolve usage from collectFallbackUsage when ACP reports none', async () => {
      const adapter = new FallbackAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      adapter.fallbackResult = {
        totalTokens: 130,
        inputTokens: 100,
        outputTokens: 20,
        thoughtTokens: 8,
        cachedReadTokens: 10,
        cachedWriteTokens: 0,
      };

      for await (const _ of adapter.prompt('hello')) {
        // exhaust
      }

      expect(await adapter.getLastRoundUsage()).toEqual(adapter.fallbackResult);
      expect(adapter.collectFallbackCalls).toEqual(['session-1']);
    });

    it('should not call collectFallbackUsage when ACP already reported usage', async () => {
      const adapter = new FallbackAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      adapter.fallbackResult = {
        totalTokens: 999,
        inputTokens: 999,
        outputTokens: 0,
      };
      acpHarness.connectionInstance?.prompt.mockResolvedValueOnce({
        stopReason: 'end_turn',
        usage: { totalTokens: 30, inputTokens: 20, outputTokens: 10 },
      });

      for await (const _ of adapter.prompt('hello')) {
        // exhaust
      }

      expect(await adapter.getLastRoundUsage()).toEqual({
        totalTokens: 30,
        inputTokens: 20,
        outputTokens: 10,
        thoughtTokens: undefined,
        cachedReadTokens: undefined,
        cachedWriteTokens: undefined,
      });
      expect(adapter.collectFallbackCalls).toEqual([]);
    });

    it('should swallow a throwing collectFallbackUsage and resolve to undefined', async () => {
      const debugSpy = rs
        .spyOn(Logger.prototype, 'debug')
        .mockImplementation(rs.fn());
      const adapter = new FallbackAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      adapter.fallbackError = new Error('db error');

      for await (const _ of adapter.prompt('hello')) {
        // exhaust
      }

      expect(await adapter.getLastRoundUsage()).toBeUndefined();
      expect(debugSpy).toHaveBeenCalledWith(
        expect.stringContaining('fallback_usage_failed: db error'),
      );

      debugSpy.mockRestore();
    });

    it('should resolve fallback usage even on a cancelled round', async () => {
      const adapter = new FallbackAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      adapter.fallbackResult = {
        totalTokens: 5,
        inputTokens: 5,
        outputTokens: 0,
      };
      acpHarness.connectionInstance?.prompt.mockResolvedValueOnce({
        stopReason: 'cancelled',
      });

      await expect(async () => {
        for await (const _ of adapter.prompt('hello')) {
          // exhaust
        }
      }).rejects.toThrow(PromptCancelledError);

      expect(await adapter.getLastRoundUsage()).toEqual(adapter.fallbackResult);
      expect(adapter.collectFallbackCalls).toEqual(['session-1']);
    });

    it('should memoize fallback usage for repeat calls', async () => {
      const adapter = new FallbackAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      adapter.fallbackResult = {
        totalTokens: 7,
        inputTokens: 7,
        outputTokens: 0,
      };

      for await (const _ of adapter.prompt('hello')) {
        // exhaust
      }

      expect(await adapter.getLastRoundUsage()).toEqual(adapter.fallbackResult);
      expect(await adapter.getLastRoundUsage()).toEqual(adapter.fallbackResult);
      expect(adapter.collectFallbackCalls).toEqual(['session-1']);
    });
  });

  describe('onActivity', () => {
    const withTurn = async (
      adapter: TestAcpAdapter,
      drive: () => Promise<void>,
    ): Promise<void> => {
      let resolvePrompt: () => void = () => undefined;
      acpHarness.connectionInstance?.prompt.mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolvePrompt = resolve;
          }),
      );
      const consumer = (async () => {
        for await (const _ of adapter.prompt('drive')) {
          // exhaust
        }
      })();
      await drive();
      resolvePrompt();
      await consumer;
    };

    it('should forward activities demuxed from session updates and allow unsubscribing', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      const activities: AgentActivity[] = [];
      const unsubscribe = adapter.onActivity(act => activities.push(act));

      await withTurn(adapter, async () => {
        await acpHarness.lastClient?.sessionUpdate({
          sessionId: 'session-1',
          update: {
            sessionUpdate: 'agent_thought_chunk',
            content: { type: 'text', text: 'Thinking...' },
          },
        });
      });

      expect(activities).toHaveLength(1);
      expect(activities[0]?.kind).toBe('thought');

      unsubscribe();

      await withTurn(adapter, async () => {
        await acpHarness.lastClient?.sessionUpdate({
          sessionId: 'session-1',
          update: {
            sessionUpdate: 'agent_thought_chunk',
            content: { type: 'text', text: 'More thoughts...' },
          },
        });
      });

      expect(activities).toHaveLength(1);
    });
  });

  describe('sendSteeringPrompt', () => {
    const connectWithSteering = async (): Promise<TestAcpAdapter> => {
      acpHarness.pendingConnectionOverrides = {
        initialize: rs.fn().mockResolvedValue({
          _meta: { steering: { supported: true } },
        }),
      };
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');
      return adapter;
    };

    it('should report an agent that is not connected as unsupported', async () => {
      const adapter = new TestAcpAdapter();

      await expect(adapter.sendSteeringPrompt('test')).resolves.toBe('unsupported');
    });

    it('should report no running prompt without sending anything when there is no active session', async () => {
      acpHarness.pendingConnectionOverrides = {
        initialize: rs.fn().mockResolvedValue({ _meta: { steering: { supported: true } } }),
      };
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      await expect(adapter.sendSteeringPrompt('test')).resolves.toBe('not_running');
      expect(acpHarness.connectionInstance?.steer).not.toHaveBeenCalled();
      expect(acpHarness.connectionInstance?.prompt).not.toHaveBeenCalled();
    });

    it('should send nothing to an agent without steering', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      expect(adapter.supportsSteering).toBe(false);
      await adapter.createSession('/repo');

      await expect(adapter.sendSteeringPrompt('redirect here')).resolves.toBe('unsupported');

      expect(acpHarness.connectionInstance?.prompt).not.toHaveBeenCalled();
      expect(acpHarness.connectionInstance?.steer).not.toHaveBeenCalled();
    });

    it('should report the text injected when the agent took it into the running prompt', async () => {
      const adapter = await connectWithSteering();

      await expect(adapter.sendSteeringPrompt('redirect wire')).resolves.toBe('injected');

      expect(acpHarness.connectionInstance?.steer).toHaveBeenCalledWith({
        sessionId: 'session-1',
        prompt: [{ type: 'text', text: 'redirect wire' }],
        _meta: { steering: { idleBehavior: 'promptRequired' } },
      });
      expect(acpHarness.connectionInstance?.prompt).not.toHaveBeenCalled();
    });

    it('should report no running prompt when the agent asks for a prompt instead', async () => {
      const adapter = await connectWithSteering();
      acpHarness.connectionInstance?.steer.mockResolvedValueOnce({ outcome: 'promptRequired' });

      await expect(adapter.sendSteeringPrompt('redirect')).resolves.toBe('not_running');
    });

    it.each([
      ['another outcome', { outcome: 'startedNewTurn' }],
      ['an empty object', {}],
      ['undefined', undefined],
    ])('should report a failure when the steering response is %s', async (_label, response) => {
      const adapter = await connectWithSteering();
      acpHarness.connectionInstance?.steer.mockResolvedValueOnce(response);

      await expect(adapter.sendSteeringPrompt('redirect')).resolves.toBe('failed');
    });

    it('should report a failure and log a warning when the _session/steering request rejects', async () => {
      const adapter = await connectWithSteering();
      expect(adapter.supportsSteering).toBe(true);

      acpHarness.connectionInstance?.steer.mockRejectedValueOnce(
        new Error('fail steer wire'),
      );
      const warnSpy = rs
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(rs.fn());

      try {
        await expect(adapter.sendSteeringPrompt('redirect wire')).resolves.toBe('failed');

        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining('steering_inject_failed (session-1): fail steer wire'),
        );
      } finally {
        warnSpy.mockRestore();
      }
    });

    it('should log a generic message when the _session/steering request rejects with a non-Error value', async () => {
      const adapter = await connectWithSteering();
      acpHarness.connectionInstance?.steer.mockRejectedValueOnce('boom');
      const warnSpy = rs
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(rs.fn());

      try {
        await expect(adapter.sendSteeringPrompt('redirect')).resolves.toBe('failed');

        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining('steering_inject_failed (session-1): Unknown error'),
        );
      } finally {
        warnSpy.mockRestore();
      }
    });
  });

  describe('closeSession', () => {
    it('should be a no-op when no active session', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      await adapter.closeSession();

      expect(acpHarness.connectionInstance?.closeSession).toHaveBeenCalledWith({
        sessionId: 'session-1',
      });
    });

    it('should call session/close and clear current session', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      await adapter.closeSession();

      expect(acpHarness.connectionInstance?.closeSession).toHaveBeenCalledWith({
        sessionId: 'session-1',
      });

      await expect(async () => {
        for await (const _ of adapter.prompt('hi')) {
          // exhaust
        }
      }).rejects.toThrow('No active session');
    });

    it('should ignore close errors gracefully', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      acpHarness.connectionInstance?.closeSession.mockRejectedValueOnce(
        new Error('close fail'),
      );

      await expect(adapter.closeSession()).resolves.toBeUndefined();
    });
  });

  describe('cancel and escalation ladder', () => {
    it('should be a no-op when not connected or no active session', async () => {
      const adapter = new TestAcpAdapter();

      await expect(adapter.cancel()).resolves.toBeUndefined();
    });

    it('should resend session/cancel without an abort prompt when steering is unsupported', async () => {
      rs.useFakeTimers();
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      acpHarness.connectionInstance?.prompt.mockImplementation(
        () => new Promise<void>(() => undefined),
      );

      const promptPromise = (async () => {
        for await (const _ of adapter.prompt('hi')) {
          // exhaust
        }
      })();

      const rejection =
        expect(promptPromise).rejects.toBeInstanceOf(PromptCancelledError);

      await adapter.cancel();

      expect(acpHarness.connectionInstance?.cancel).toHaveBeenCalledWith({
        sessionId: 'session-1',
      });

      await rs.advanceTimersByTimeAsync(5000);
      expect(acpHarness.connectionInstance?.cancel).toHaveBeenCalledTimes(2);
      expect(acpHarness.connectionInstance?.prompt).not.toHaveBeenCalledWith(
        expect.objectContaining({
          prompt: [{ type: 'text', text: CANCEL_ABORT_PROMPT_TEXT }],
        }),
      );

      await rs.advanceTimersByTimeAsync(15000);

      await rejection;
    });

    it('should inject the abort prompt through steering when supported', async () => {
      rs.useFakeTimers();
      acpHarness.pendingConnectionOverrides = {
        initialize: rs.fn().mockResolvedValue({
          _meta: { steering: { supported: true } },
        }),
      };
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      acpHarness.connectionInstance?.prompt.mockImplementation(
        () => new Promise<void>(() => undefined),
      );

      const promptPromise = (async () => {
        for await (const _ of adapter.prompt('hi')) {
          // exhaust
        }
      })();
      const rejection =
        expect(promptPromise).rejects.toBeInstanceOf(PromptCancelledError);

      await adapter.cancel();
      await rs.advanceTimersByTimeAsync(5000);

      expect(acpHarness.connectionInstance?.steer).toHaveBeenCalledWith(
        expect.objectContaining({
          prompt: [{ type: 'text', text: CANCEL_ABORT_PROMPT_TEXT }],
        }),
      );
      expect(acpHarness.connectionInstance?.cancel).toHaveBeenCalledTimes(1);

      await rs.advanceTimersByTimeAsync(15000);
      await rejection;
    });

    it('should drop the session and the transport when the cancel is forced', async () => {
      rs.useFakeTimers();
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');
      const proc = acpHarness.spawnedProcs[0];

      acpHarness.connectionInstance?.prompt.mockImplementation(
        () => new Promise<void>(() => undefined),
      );
      const promptPromise = (async () => {
        for await (const _ of adapter.prompt('hi')) {
          // exhaust
        }
      })();
      const rejection =
        expect(promptPromise).rejects.toBeInstanceOf(PromptCancelledError);

      await adapter.cancel();
      await rs.advanceTimersByTimeAsync(20000);
      await rejection;

      expect(proc?.kill).toHaveBeenCalled();
      expect(adapter.currentSessionId).toBeUndefined();

      await adapter.connect();
      expect(acpHarness.spawnedProcs).toHaveLength(2);
    });

    it('should emit cancellation activity on cancel', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      const activities: AgentActivity[] = [];
      adapter.onActivity(a => activities.push(a));

      let resolvePrompt: (val: unknown) => void = () => undefined;
      acpHarness.connectionInstance?.prompt.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolvePrompt = resolve;
          }),
      );

      const promptPromise = (async () => {
        for await (const _ of adapter.prompt('hi')) {
          // exhaust
        }
      })();

      await adapter.cancel();
      resolvePrompt({ stopReason: 'cancelled' });

      try {
        await promptPromise;
      } catch {
        // ignore PromptCancelledError
      }

      expect(activities.some(a => a.kind === 'cancelled')).toBe(true);
    });

    it('should log warning if sendCancelNotification fails', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      acpHarness.connectionInstance?.prompt.mockImplementation(
        () => new Promise<void>(() => undefined),
      );
      acpHarness.connectionInstance?.cancel.mockImplementationOnce(() => {
        throw new Error('cancel notify boom');
      });
      const warnSpy = rs
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(rs.fn());
      const iterator = adapter.prompt('hi')[Symbol.asyncIterator]();
      void iterator.next().catch(() => undefined);

      await adapter.cancel();

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('cancel_failed'),
      );
      warnSpy.mockRestore();
      await adapter.disconnect();
    });
  });

  describe('transport lost', () => {
    it.each(['exit', 'error'])(
      'should reset the session when the agent process emits %s',
      async (event) => {
        const warnSpy = rs
          .spyOn(Logger.prototype, 'warn')
          .mockImplementation(rs.fn());
        const adapter = new TestAcpAdapter();
        await adapter.connect();
        await adapter.createSession('/repo');
        const proc = acpHarness.spawnedProcs[0];

        proc?.emit(event, 1);

        expect(adapter.currentSessionId).toBeUndefined();
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining('agent_process_exited'),
        );
        await adapter.connect();
        expect(acpHarness.spawnedProcs).toHaveLength(2);
        warnSpy.mockRestore();
      },
    );

    it('should fail an in-flight prompt when the agent process exits', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');
      acpHarness.connectionInstance?.prompt.mockImplementation(
        () => new Promise<void>(() => undefined),
      );

      const promptPromise = (async () => {
        for await (const _ of adapter.prompt('hi')) {
          // exhaust
        }
      })();
      const rejection = expect(promptPromise).rejects.toThrow(
        'Error returned by the agent (test)',
      );
      acpHarness.spawnedProcs[0]?.emit('exit', 1);

      await rejection;
    });

    it('should ignore the exit caused by its own disconnect', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      const proc = acpHarness.spawnedProcs[0];

      await adapter.disconnect();

      expect(proc?.listenerCount('exit')).toBe(0);
      expect(proc?.listenerCount('error')).toBe(0);
    });
  });

  it('should load a session into the directory it is given unless the agent says otherwise', () => {
    expect(new TestAcpAdapter().keepsSessionDirectory).toBe(false);
  });

  describe('MCP servers', () => {
    it('should pass the HTTP MCP servers to session/new and session/load when the agent advertises them', async () => {
      advertiseHttpMcp();
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      await adapter.createSession('/repo', { mcpServers: [HTTP_MCP_SERVER] });
      await adapter.loadSession('/repo', 'conv-1', { mcpServers: [HTTP_MCP_SERVER] });

      expect(acpHarness.connectionInstance?.newSession).toHaveBeenLastCalledWith({ cwd: '/repo', mcpServers: [ACP_HTTP_MCP_SERVER] });
      expect(acpHarness.connectionInstance?.loadSession).toHaveBeenCalledWith({ sessionId: 'conv-1', cwd: '/repo', mcpServers: [ACP_HTTP_MCP_SERVER] });
    });

    it('should refuse to start or load a session with MCP servers when the agent does not advertise HTTP MCP servers, naming the agent', async () => {
      class ClaudeLikeAdapter extends TestAcpAdapter {
        override readonly agentName = 'claude';
      }
      acpHarness.pendingConnectionOverrides = {
        initialize: rs.fn().mockResolvedValue({ agentCapabilities: { loadSession: true, mcpCapabilities: { sse: true } } }),
      };
      const adapter = new ClaudeLikeAdapter();
      await adapter.connect();
      const newSessionsBefore = acpHarness.connectionInstance?.newSession.mock.calls.length;

      const created = await adapter.createSession('/repo', { mcpServers: [HTTP_MCP_SERVER] }).then(() => undefined, (error: unknown) => error);
      const loaded = await adapter.loadSession('/repo', 'conv-1', { mcpServers: [HTTP_MCP_SERVER] }).then(() => undefined, (error: unknown) => error);

      expect(created).toBeInstanceOf(AgentHttpMcpUnsupportedError);
      expect(loaded).toBeInstanceOf(AgentHttpMcpUnsupportedError);
      expect((created as AgentHttpMcpUnsupportedError).permanent).toBe(true);
      expect((created as Error).message).toBe('Claude Code cannot work here: its CLI does not take MCP servers over HTTP, which agents need to reach the board, the skills and the previews. Update Claude Code or choose another agent.');
      expect(acpHarness.connectionInstance?.newSession.mock.calls.length).toBe(newSessionsBefore);
      expect(acpHarness.connectionInstance?.loadSession).not.toHaveBeenCalled();
      await expect(adapter.createSession('/repo')).resolves.toBeUndefined();
    });

    it('should attach nothing to the discovery and effort probing sessions', async () => {
      advertiseHttpMcp();
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo', { mcpServers: [HTTP_MCP_SERVER] });

      await adapter.getAvailableEffortsForModel('m1');

      const sessions = acpHarness.connectionInstance?.newSession.mock.calls.map(([params]) => params);
      expect(sessions).toEqual([
        { cwd: expect.any(String), mcpServers: [] },
        { cwd: '/repo', mcpServers: [ACP_HTTP_MCP_SERVER] },
        { cwd: expect.any(String), mcpServers: [] },
      ]);
    });
  });

  describe('loadSession', () => {
    const loadCapable = () => {
      acpHarness.pendingConnectionOverrides = {
        initialize: rs.fn().mockResolvedValue({
          agentCapabilities: { loadSession: true },
        }),
      };
    };

    it('should throw when called before connect()', async () => {
      const adapter = new TestAcpAdapter();

      await expect(adapter.loadSession('/repo', 'conv-1')).rejects.toThrow(
        'Not connected',
      );
    });

    it('should return false when the agent does not advertise loadSession', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      const loaded = await adapter.loadSession('/repo', 'conv-1');

      expect(loaded).toBe(false);
      expect(acpHarness.connectionInstance?.loadSession).not.toHaveBeenCalled();
      expect(adapter.currentSessionId).toBeUndefined();
    });

    it('should load the session, attach it and apply its config options', async () => {
      loadCapable();
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      acpHarness.connectionInstance?.loadSession.mockResolvedValueOnce({
        configOptions: [
          modelConfigOption({
            currentValue: 'm1',
            options: [{ value: 'm1', name: 'Model 1' }],
          }),
        ],
      });

      const loaded = await adapter.loadSession('/repo', 'conv-1');

      expect(loaded).toBe(true);
      expect(acpHarness.connectionInstance?.loadSession).toHaveBeenCalledWith({
        sessionId: 'conv-1',
        cwd: '/repo',
        mcpServers: [],
      });
      expect(adapter.currentSessionId).toBe('conv-1');
      expect(adapter.getAvailableModels()?.currentModelId).toBe('m1');

      acpHarness.connectionInstance?.prompt.mockResolvedValueOnce({
        stopReason: 'end_turn',
      });
      for await (const _ of adapter.prompt('hello')) {
        // exhaust
      }

      expect(acpHarness.connectionInstance?.prompt).toHaveBeenCalledWith({
        sessionId: 'conv-1',
        prompt: [{ type: 'text', text: 'hello' }],
      });
    });

    it('should drop the replayed history and stream live updates of the loaded session', async () => {
      loadCapable();
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      acpHarness.connectionInstance?.loadSession.mockImplementationOnce(async () => {
        await acpHarness.lastClient?.sessionUpdate({
          ...messageChunk('old history'),
          sessionId: 'conv-1',
        });
        return {};
      });
      await adapter.loadSession('/repo', 'conv-1');

      let resolvePrompt: (value: unknown) => void = () => undefined;
      acpHarness.connectionInstance?.prompt.mockImplementation(
        () => new Promise((resolve) => {
          resolvePrompt = resolve;
        }),
      );
      const received: AgentUpdate[] = [];
      const consumer = (async () => {
        for await (const update of adapter.prompt('hello')) {
          received.push(update);
        }
      })();
      await acpHarness.lastClient?.sessionUpdate({ ...messageChunk('live'), sessionId: 'conv-1' });
      resolvePrompt({ stopReason: 'end_turn' });
      await consumer;

      expect(received).toEqual([{ kind: 'text', text: 'live' }]);
    });

    it('should keep cached config options when the load response has none', async () => {
      loadCapable();
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      await expect(adapter.loadSession('/repo', 'conv-1')).resolves.toBe(true);
      expect(adapter.getAvailableModels()).toBeNull();
    });

    it('should return false and log when the agent rejects the load', async () => {
      loadCapable();
      const warnSpy = rs
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(rs.fn());
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      acpHarness.connectionInstance?.loadSession.mockRejectedValueOnce(
        new Error('unknown conversation'),
      );

      const loaded = await adapter.loadSession('/repo', 'conv-1');

      expect(loaded).toBe(false);
      expect(adapter.currentSessionId).toBeUndefined();
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('load_session_failed (conv-1): unknown conversation'),
      );
      warnSpy.mockRestore();
    });

    it('should log a generic message when the load rejects with a non-Error', async () => {
      loadCapable();
      const warnSpy = rs
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(rs.fn());
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      acpHarness.connectionInstance?.loadSession.mockRejectedValueOnce('boom');

      await expect(adapter.loadSession('/repo', 'conv-1')).resolves.toBe(false);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Unknown error'),
      );
      warnSpy.mockRestore();
    });
  });

  describe('disconnect', () => {
    it('should be a no-op when not connected', async () => {
      const adapter = new TestAcpAdapter();

      await expect(adapter.disconnect()).resolves.toBeUndefined();
    });

    it('should close connection, kill subprocess, and reset state', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      const proc = acpHarness.spawnedProcs[0];

      await adapter.disconnect();

      expect(proc?.kill).toHaveBeenCalled();
      expect(adapter.getAvailableModels()).toBeNull();
    });
  });

  describe('transport errors', () => {
    it('should wrap initialize() rejections from connect() with agent name', async () => {
      acpHarness.pendingConnectionOverrides = {
        initialize: rs.fn().mockRejectedValueOnce(new Error('init fail')),
      };

      const adapter = new TestAcpAdapter();
      await expect(adapter.connect()).rejects.toThrow(
        'Error returned by the agent (test)',
      );
    });

    it('should release the failed transport so a later connect() spawns a fresh agent', async () => {
      acpHarness.pendingConnectionOverrides = {
        initialize: rs.fn().mockRejectedValueOnce(new Error('init fail')),
      };
      const adapter = new TestAcpAdapter();

      await expect(adapter.connect()).rejects.toThrow('init fail');
      expect(acpHarness.spawnedProcs[0]!.kill).toHaveBeenCalled();

      acpHarness.pendingConnectionOverrides = null;
      await adapter.connect();

      expect(acpHarness.spawnedProcs).toHaveLength(2);
      await expect(adapter.createSession('/repo')).resolves.toBeUndefined();
    });

    it('should wrap newSession() rejections from createSession', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockRejectedValueOnce(
        new Error('session failed'),
      );

      await expect(adapter.createSession('/repo')).rejects.toThrow(
        'Error returned by the agent (test)',
      );
    });

    it('should format transport error with stderr buffer when present', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      const proc = acpHarness.spawnedProcs[0];
      let rejectNewSession: (err: Error) => void = () => undefined;
      acpHarness.connectionInstance?.newSession.mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectNewSession = reject;
          }),
      );

      const sessionPromise = adapter.createSession('/repo');
      await Promise.resolve();

      proc?.stderr.emit(
        'data',
        Buffer.from('fatal: process crashed with error 123'),
      );
      rejectNewSession(new Error('channel closed'));

      await expect(sessionPromise).rejects.toThrow(
        /fatal: process crashed with error 123/,
      );
    });

    it('should stringify a non-Error rejection', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();

      acpHarness.connectionInstance?.newSession.mockRejectedValueOnce(
        'raw string error',
      );

      await expect(adapter.createSession('/repo')).rejects.toThrow(
        'raw string error',
      );
    });
  });

  describe('lastAgentMessage capture', () => {
    it('should update lastAgentMessage when text chunk arrives', async () => {
      const adapter = new TestAcpAdapter();
      await adapter.connect();
      await adapter.createSession('/repo');

      let resolvePrompt: () => void = () => undefined;
      acpHarness.connectionInstance?.prompt.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            resolvePrompt = resolve;
          }),
      );

      const consumer = (async () => {
        for await (const _ of adapter.prompt('hi')) {
          // exhaust
        }
      })();

      await acpHarness.lastClient?.sessionUpdate(messageChunk('captured text'));

      resolvePrompt();
      await consumer;

      expect(adapter.lastAgentMessage).toBe('captured text');
    });
  });
});
