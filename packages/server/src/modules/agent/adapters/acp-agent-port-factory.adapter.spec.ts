import { beforeEach, describe, expect, it } from '@rstest/core';

import { StubUserPath } from '../../paths/testing/stub-user-path.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import type { IProcessRunnerPort } from '../ports/process-runner.port.js';
import { StubFileSystem } from '../testing/stub-file-system.port.js';

import { AcpAgentPortFactoryAdapter } from './acp-agent-port-factory.adapter.js';
import { AntigravityAdapter } from './antigravity.adapter.js';
import { ClaudeCodeAdapter } from './claude-code.adapter.js';
import { CodexAdapter } from './codex.adapter.js';
import { CopilotAdapter } from './copilot.adapter.js';
import { CursorAdapter } from './cursor.adapter.js';
import { OpenCodeAdapter } from './opencode.adapter.js';


describe('AcpAgentPortFactoryAdapter', () => {
  let fileSystem: StubFileSystem;
  let factory: AcpAgentPortFactoryAdapter;
  let userPath: StubUserPath;

  beforeEach(() => {
    fileSystem = new StubFileSystem();
    userPath = new StubUserPath();
    factory = new AcpAgentPortFactoryAdapter(
      fileSystem,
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
    it.each([
      ['agy', 'agy'],
      ['claude', 'claude'],
      ['copilot', 'copilot'],
      ['codex', 'codex'],
      ['cursor', 'cursor-agent'],
      ['cursor', 'agent'],
      ['opencode', 'opencode'],
    ])('should offer %s when %s is in the PATH', (agentId, binary) => {
      fileSystem.addBinary(binary);

      expect(factory.isAgentAvailable(agentId)).toBe(true);
      expect(factory.listAvailableAgents().map(agent => agent.agentId)).toEqual([agentId]);
    });

    it('should offer no agent when no CLI is in the PATH', () => {
      expect(factory.listAvailableAgents()).toEqual([]);
      expect(factory.listAgents()).toHaveLength(6);
      expect(factory.isAgentAvailable('claude')).toBe(false);
    });

    it('should keep the catalog order when listing the available agents', () => {
      fileSystem.addBinary('codex');
      fileSystem.addBinary('claude');

      expect(factory.listAvailableAgents()).toEqual([
        { agentId: 'claude', displayName: 'Claude Code' },
        { agentId: 'codex', displayName: 'OpenAI Codex' },
      ]);
    });

    it('should resolve the command of an agent from the first of its binaries on the PATH', () => {
      fileSystem.addBinary('cursor-agent', '/home/me/.local/bin/cursor-agent');

      expect(factory.resolveCommand('cursor')).toBe('/home/me/.local/bin/cursor-agent');
      expect(factory.resolveCommand('claude')).toBeNull();
      expect(factory.resolveCommand('gpt')).toBeNull();
    });

    it('should not offer an unknown agent', () => {
      expect(factory.isAgentAvailable('gpt')).toBe(false);
    });

    it('should see an agent installed after the factory was created, reading the user PATH again when it is missing', () => {
      expect(factory.isAgentAvailable('copilot')).toBe(false);
      expect(userPath.staleRefreshes).toBe(1);

      fileSystem.addBinary('copilot');

      expect(factory.isAgentAvailable('copilot')).toBe(true);
      expect(userPath.staleRefreshes).toBe(1);
    });

    it('should create an agent that is not in the PATH', () => {
      expect(factory.isAgentAvailable('claude')).toBe(false);
      expect(factory.create('claude')).toBeInstanceOf(ClaudeCodeAdapter);
    });
  });

  describe('defaultAgentId', () => {
    it('should be agy when it is available', () => {
      fileSystem.addBinary('claude');
      fileSystem.addBinary('agy');

      expect(factory.defaultAgentId).toBe('agy');
    });

    it('should be the first available agent when agy is not installed', () => {
      fileSystem.addBinary('codex');
      fileSystem.addBinary('cursor-agent');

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
