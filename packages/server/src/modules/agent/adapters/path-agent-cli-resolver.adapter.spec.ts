import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { StubFileSystem } from '../../storage/testing/stub-file-system.port.js';
import { WindowsShimService } from '../services/windows-shim.service.js';

import { PathAgentCliResolverAdapter } from './path-agent-cli-resolver.adapter.js';


describe('PathAgentCliResolverAdapter', () => {
  let fileSystem: StubFileSystem;

  const resolve = (agentId: string, codexPath = '') =>
    new PathAgentCliResolverAdapter(fileSystem, new StubRuntimeSettings({ CODEX_PATH: codexPath }), new WindowsShimService(fileSystem)).resolve(agentId);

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
    it('should take CODEX_PATH first', () => {
      fileSystem.addBinary('codex', '/usr/bin/codex');
      fileSystem.readableFiles.add('/opt/codex/bin/codex');

      expect(resolve('codex', '/opt/codex/bin/codex')).toBe('/opt/codex/bin/codex');
    });

    it('should fall back to the PATH when the CODEX_PATH file does not exist', () => {
      fileSystem.addBinary('codex', '/usr/bin/codex');

      expect(resolve('codex', '/opt/missing/codex')).toBe('/usr/bin/codex');
    });

    it('should take the PATH second, keeping an npm .cmd shim as it is', () => {
      fileSystem.addBinary('codex', 'C:\\npm\\codex.cmd');

      expect(resolve('codex')).toBe('C:\\npm\\codex.cmd');
    });

    it('should find nothing when neither has it', () => {
      expect(resolve('codex')).toBeNull();
    });

    it('should leave CODEX_PATH to codex alone', () => {
      expect(resolve('claude', '/opt/codex')).toBeNull();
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
