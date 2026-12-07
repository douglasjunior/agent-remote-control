import { beforeEach, describe, expect, it } from '@rstest/core';

import type { IProcessRunnerPort } from '../../child-processes/ports/process-runner.port.js';
import { StubUserPath } from '../../paths/testing/stub-user-path.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { StubFileSystem } from '../../storage/testing/stub-file-system.port.js';
import { StubAgentCliResolver } from '../testing/stub-agent-cli-resolver.js';

import { AcpAgentPortFactoryAdapter } from './acp-agent-port-factory.adapter.js';
import { AntigravityAdapter } from './antigravity.adapter.js';
import { ClaudeCodeAdapter } from './claude-code.adapter.js';
import { CodexAdapter } from './codex.adapter.js';
import { CopilotAdapter } from './copilot.adapter.js';
import { CursorAdapter } from './cursor.adapter.js';
import { OpenCodeAdapter } from './opencode.adapter.js';


describe('AcpAgentPortFactoryAdapter', () => {
  let resolver: StubAgentCliResolver;
  let factory: AcpAgentPortFactoryAdapter;
  let userPath: StubUserPath;

  beforeEach(() => {
    resolver = new StubAgentCliResolver();
    userPath = new StubUserPath();
    factory = new AcpAgentPortFactoryAdapter(
      resolver,
      new StubFileSystem(),
      {} as IProcessRunnerPort,
      userPath,
      new StubRuntimeSettings(),
    );
  });

  it('should list every supported agent', () => {
    expect(factory.listAgents()).toEqual([
      { agentId: 'agy', displayName: 'Antigravity' },
      { agentId: 'claude', displayName: 'Claude Code' },
      { agentId: 'copilot', displayName: 'GitHub Copilot' },
      { agentId: 'codex', displayName: 'OpenAI Codex' },
      { agentId: 'cursor', displayName: 'Cursor' },
      { agentId: 'opencode', displayName: 'OpenCode' },
    ]);
  });

  describe('availability', () => {
    it.each(['agy', 'claude', 'copilot', 'codex', 'cursor', 'opencode'])('should offer %s when its CLI resolves', (agentId) => {
      resolver.paths[agentId] = `/bin/${agentId}`;

      expect(factory.isAgentAvailable(agentId)).toBe(true);
      expect(factory.listAvailableAgents().map(agent => agent.agentId)).toEqual([agentId]);
    });

    it('should offer no agent when no CLI resolves', () => {
      expect(factory.listAvailableAgents()).toEqual([]);
      expect(factory.listAgents()).toHaveLength(6);
      expect(factory.isAgentAvailable('claude')).toBe(false);
    });

    it('should keep the catalog order when listing the available agents', () => {
      resolver.paths.codex = '/bin/codex';
      resolver.paths.claude = '/bin/claude';

      expect(factory.listAvailableAgents()).toEqual([
        { agentId: 'claude', displayName: 'Claude Code' },
        { agentId: 'codex', displayName: 'OpenAI Codex' },
      ]);
    });

    it('should not offer an unknown agent', () => {
      expect(factory.isAgentAvailable('gpt')).toBe(false);
    });

    it('should see an agent installed after the factory was created, reading the user PATH again when it is missing', () => {
      expect(factory.isAgentAvailable('copilot')).toBe(false);
      expect(userPath.staleRefreshes).toBe(1);

      resolver.paths.copilot = '/bin/copilot';

      expect(factory.isAgentAvailable('copilot')).toBe(true);
      expect(userPath.staleRefreshes).toBe(1);
    });

    it('should create an agent whose CLI does not resolve', () => {
      expect(factory.isAgentAvailable('claude')).toBe(false);
      expect(factory.create('claude')).toBeInstanceOf(ClaudeCodeAdapter);
    });
  });

  describe('defaultAgentId', () => {
    it('should be agy when it is available', () => {
      resolver.paths.claude = '/bin/claude';
      resolver.paths.agy = '/bin/agy';

      expect(factory.defaultAgentId).toBe('agy');
    });

    it('should be the first available agent when agy is not installed', () => {
      resolver.paths.codex = '/bin/codex';
      resolver.paths.cursor = '/bin/cursor-agent';

      expect(factory.defaultAgentId).toBe('codex');
    });

    it('should be agy when no agent is available', () => {
      expect(factory.defaultAgentId).toBe('agy');
    });
  });

  it.each([
    ['agy', AntigravityAdapter],
    ['claude', ClaudeCodeAdapter],
    ['copilot', CopilotAdapter],
    ['codex', CodexAdapter],
    ['cursor', CursorAdapter],
    ['opencode', OpenCodeAdapter],
  ])('should create the %s adapter', (agentId, adapterClass) => {
    expect(factory.create(agentId)).toBeInstanceOf(adapterClass);
  });

  it('should create ports whose agent name is the listed agent id', () => {
    for (const { agentId } of factory.listAgents()) {
      expect(factory.create(agentId).agentName).toBe(agentId);
    }
  });

  it('should create a new port on every call', () => {
    expect(factory.create('claude')).not.toBe(factory.create('claude'));
  });

  it('should reject an unknown agent', () => {
    expect(() => factory.create('gpt')).toThrow('Unknown agent "gpt". Available agents: agy, claude, copilot, codex, cursor, opencode.');
  });
});
