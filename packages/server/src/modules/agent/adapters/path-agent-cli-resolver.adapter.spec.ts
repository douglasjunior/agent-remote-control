import { beforeEach, describe, expect, it } from '@rstest/core';

import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { StubFileSystem } from '../testing/stub-file-system.port.js';

import { PathAgentCliResolverAdapter } from './path-agent-cli-resolver.adapter.js';


const MZ = Uint8Array.from([0x4d, 0x5a, 0x90, 0x00]);
const PLACEHOLDER = new TextEncoder().encode('#!/usr/bin/env node');

const NPM = 'C:\\Users\\me\\AppData\\Roaming\\npm';
const PACKAGE = `${NPM}\\node_modules\\@anthropic-ai\\claude-code`;

describe('PathAgentCliResolverAdapter', () => {
  let fileSystem: StubFileSystem;

  const resolve = (agentId: string, codexPath = '') =>
    new PathAgentCliResolverAdapter(fileSystem, new StubRuntimeSettings({ CODEX_PATH: codexPath })).resolve(agentId);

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

    it('should count a .exe that starts with MZ', () => {
      fileSystem.addBinary('claude', 'C:\\Users\\me\\.local\\bin\\claude.exe');
      fileSystem.fileStarts.set('C:\\Users\\me\\.local\\bin\\claude.exe', MZ);

      expect(resolve('claude')).toBe('C:\\Users\\me\\.local\\bin\\claude.exe');
    });

    it('should not count a .exe that is the text placeholder of the npm package', () => {
      fileSystem.addBinary('claude', 'C:\\bin\\claude.exe');
      fileSystem.fileStarts.set('C:\\bin\\claude.exe', PLACEHOLDER);

      expect(resolve('claude')).toBeNull();
    });

    it('should not count a .exe that cannot be read', () => {
      fileSystem.addBinary('claude', 'C:\\bin\\claude.exe');

      expect(resolve('claude')).toBeNull();
    });

    describe('shims', () => {
      const shim = (target: string, command = `"%dp0%\\${target}"`) => {
        fileSystem.addBinary('claude', `${NPM}\\claude.cmd`);
        fileSystem.texts.set(`${NPM}\\claude.cmd`, `@ECHO off\r\nIF EXIST "%dp0%\\node.exe" (\r\n  SET "_prog=%dp0%\\node.exe"\r\n)\r\n"%_prog%" ${command} %*\r\n`);
      };

      it('should follow an npm shim to the cli.js of an older release', () => {
        shim('node_modules\\@anthropic-ai\\claude-code\\cli.js');
        fileSystem.readableFiles.add(`${PACKAGE}\\cli.js`);

        expect(resolve('claude')).toBe(`${PACKAGE}\\cli.js`);
      });

      it('should follow a pnpm shim, which points up and back down', () => {
        shim('', '"%~dp0\\..\\pnpm\\global\\5\\node_modules\\@anthropic-ai\\claude-code\\cli.js"');
        fileSystem.readableFiles.add('C:\\Users\\me\\AppData\\Roaming\\pnpm\\global\\5\\node_modules\\@anthropic-ai\\claude-code\\cli.js');

        expect(resolve('claude')).toBe('C:\\Users\\me\\AppData\\Roaming\\pnpm\\global\\5\\node_modules\\@anthropic-ai\\claude-code\\cli.js');
      });

      it('should follow a shim to the native claude.exe of a recent release when it is a real executable', () => {
        shim('node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe');
        fileSystem.readableFiles.add(`${PACKAGE}\\bin\\claude.exe`);
        fileSystem.fileStarts.set(`${PACKAGE}\\bin\\claude.exe`, MZ);

        expect(resolve('claude')).toBe(`${PACKAGE}\\bin\\claude.exe`);
      });

      it('should not count a shim whose claude.exe is still the placeholder', () => {
        shim('node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe');
        fileSystem.readableFiles.add(`${PACKAGE}\\bin\\claude.exe`);
        fileSystem.fileStarts.set(`${PACKAGE}\\bin\\claude.exe`, PLACEHOLDER);

        expect(resolve('claude')).toBeNull();
      });

      it('should follow a yarn shim to the shim in node_modules/.bin and from there to its target', () => {
        const yarn = 'C:\\Users\\me\\AppData\\Local\\Yarn\\bin';
        const bin = 'C:\\Users\\me\\AppData\\Local\\Yarn\\Data\\global\\node_modules\\.bin';
        fileSystem.addBinary('claude', `${yarn}\\claude.cmd`);
        fileSystem.texts.set(`${yarn}\\claude.cmd`, '@"%~dp0\\..\\Data\\global\\node_modules\\.bin\\claude.cmd" %*');
        fileSystem.texts.set(`${bin}\\claude.cmd`, '"%_prog%" "%dp0%\\..\\@anthropic-ai\\claude-code\\cli.js" %*');
        fileSystem.readableFiles.add('C:\\Users\\me\\AppData\\Local\\Yarn\\Data\\global\\node_modules\\@anthropic-ai\\claude-code\\cli.js');

        expect(resolve('claude')).toBe('C:\\Users\\me\\AppData\\Local\\Yarn\\Data\\global\\node_modules\\@anthropic-ai\\claude-code\\cli.js');
      });

      it('should follow at most three shims', () => {
        fileSystem.addBinary('claude', 'C:\\s\\a.cmd');
        fileSystem.texts.set('C:\\s\\a.cmd', '"%dp0%\\b.cmd"');
        fileSystem.texts.set('C:\\s\\b.cmd', '"%dp0%\\c.cmd"');
        fileSystem.texts.set('C:\\s\\c.cmd', '"%dp0%\\d.cmd"');
        fileSystem.texts.set('C:\\s\\d.cmd', '"%dp0%\\cli.js"');
        fileSystem.readableFiles.add('C:\\s\\cli.js');
        fileSystem.readableFiles.add('C:\\s\\d.cmd');

        expect(resolve('claude')).toBeNull();
      });

      it('should follow a .bat shim too', () => {
        fileSystem.addBinary('claude', 'C:\\s\\claude.bat');
        fileSystem.texts.set('C:\\s\\claude.bat', '"%dp0%\\cli.js"');
        fileSystem.readableFiles.add('C:\\s\\cli.js');

        expect(resolve('claude')).toBe('C:\\s\\cli.js');
      });

      it('should not count a shim whose target does not exist', () => {
        shim('node_modules\\@anthropic-ai\\claude-code\\cli.js');

        expect(resolve('claude')).toBeNull();
      });

      it('should not count a shim with no recognizable target', () => {
        fileSystem.addBinary('claude', `${NPM}\\claude.cmd`);
        fileSystem.texts.set(`${NPM}\\claude.cmd`, '@echo off\r\nclaude-real %*');

        expect(resolve('claude')).toBeNull();
      });

      it('should not count a shim that cannot be read', () => {
        fileSystem.addBinary('claude', `${NPM}\\claude.cmd`);

        expect(resolve('claude')).toBeNull();
      });

      it('should not count a shim whose target is neither a .exe nor a .js', () => {
        shim('node_modules\\claude-code\\bin\\claude.sh');
        fileSystem.readableFiles.add(`${NPM}\\node_modules\\claude-code\\bin\\claude.sh`);

        expect(resolve('claude')).toBeNull();
      });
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
