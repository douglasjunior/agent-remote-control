import { StubFileSystem } from '../../storage/testing/stub-file-system.port.js';
import { WindowsShimService } from '../services/windows-shim.service.js';

import { PathAgentCliResolverAdapter } from './path-agent-cli-resolver.adapter.js';


describe('PathAgentCliResolverAdapter', () => {
  let fileSystem: StubFileSystem;

  const resolve = (agentId: string) => new PathAgentCliResolverAdapter(fileSystem, new WindowsShimService(fileSystem)).resolve(agentId);

  beforeEach(() => {
    fileSystem = new StubFileSystem();
  });

  describe('claude', () => {
    it('should find nothing when claude is not on the PATH', () => {
      expect(resolve('claude')).toBeNull();
    });

    it('should use a plain path as it is', () => {
      fileSystem.addBinary('claude', '/home/me/.local/bin/claude');

      expect(resolve('claude')).toBe('/home/me/.local/bin/claude');
    });

    it('should run the path through the shim rules, since its bridge runs it without a shell', () => {
      fileSystem.addBinary('claude', 'C:\\s\\claude.bat');
      fileSystem.texts.set('C:\\s\\claude.bat', '"%dp0%\\cli.js"');
      fileSystem.readableFiles.add('C:\\s\\cli.js');
      expect(resolve('claude')).toBe('C:\\s\\cli.js');

      fileSystem.addBinary('claude', 'C:\\bin\\claude.exe');
      expect(resolve('claude')).toBeNull();
    });
  });

  describe('codex', () => {
    it('should take the PATH, keeping an npm .cmd shim as it is', () => {
      fileSystem.addBinary('codex', 'C:\\npm\\codex.cmd');

      expect(resolve('codex')).toBe('C:\\npm\\codex.cmd');
    });

    it('should find nothing when the PATH has no codex', () => {
      expect(resolve('codex')).toBeNull();
    });
  });

  describe('the other agents', () => {
    it('should resolve the first binary of the agent found on the PATH', () => {
      fileSystem.addBinary('agent', '/usr/local/bin/agent');
      fileSystem.addBinary('cursor-agent', '/home/me/.local/bin/cursor-agent');

      expect(resolve('cursor')).toBe('/home/me/.local/bin/cursor-agent');
    });

    it('should fall back to the generic agent binary of Cursor', () => {
      fileSystem.addBinary('agent', '/usr/local/bin/agent');

      expect(resolve('cursor')).toBe('/usr/local/bin/agent');
    });

    it.each(['agy', 'copilot', 'opencode'])('should resolve %s from the PATH', (agentId) => {
      fileSystem.addBinary(agentId);

      expect(resolve(agentId)).toBe(`/usr/bin/${agentId}`);
    });

    it('should find nothing for an agent missing from the PATH or unknown', () => {
      expect(resolve('opencode')).toBeNull();
      expect(resolve('gpt')).toBeNull();
    });
  });
});
