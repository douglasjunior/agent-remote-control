import { StubFileSystem } from '../../storage/testing/stub-file-system.port.js';

import { WindowsShimService } from './windows-shim.service.js';


const MZ = Uint8Array.from([0x4d, 0x5a, 0x90, 0x00]);
const PLACEHOLDER = new TextEncoder().encode('#!/usr/bin/env node');

const NPM = 'C:\\Users\\me\\AppData\\Roaming\\npm';
const PACKAGE = `${NPM}\\node_modules\\@anthropic-ai\\claude-code`;

describe('WindowsShimService', () => {
  let fileSystem: StubFileSystem;

  /** The path `claude` has on the `PATH`, as the resolver hands it over. */
  const runnable = () => new WindowsShimService(fileSystem).runnable(fileSystem.resolveInPath('claude') ?? '<missing>');

  beforeEach(() => {
    fileSystem = new StubFileSystem();
  });

  describe('runnable', () => {
    it('should use a plain path as it is', () => {
      fileSystem.addBinary('claude', '/home/me/.local/bin/claude');

      expect(runnable()).toBe('/home/me/.local/bin/claude');
    });

    it('should count a .exe that starts with MZ', () => {
      fileSystem.addBinary('claude', 'C:\\Users\\me\\.local\\bin\\claude.exe');
      fileSystem.fileStarts.set('C:\\Users\\me\\.local\\bin\\claude.exe', MZ);

      expect(runnable()).toBe('C:\\Users\\me\\.local\\bin\\claude.exe');
    });

    it('should not count a .exe that is the text placeholder of the npm package', () => {
      fileSystem.addBinary('claude', 'C:\\bin\\claude.exe');
      fileSystem.fileStarts.set('C:\\bin\\claude.exe', PLACEHOLDER);

      expect(runnable()).toBeNull();
    });

    it('should not count a .exe that cannot be read', () => {
      fileSystem.addBinary('claude', 'C:\\bin\\claude.exe');

      expect(runnable()).toBeNull();
    });

    describe('shims', () => {
      const shim = (target: string, command = `"%dp0%\\${target}"`) => {
        fileSystem.addBinary('claude', `${NPM}\\claude.cmd`);
        fileSystem.texts.set(`${NPM}\\claude.cmd`, `@ECHO off\r\nIF EXIST "%dp0%\\node.exe" (\r\n  SET "_prog=%dp0%\\node.exe"\r\n)\r\n"%_prog%" ${command} %*\r\n`);
      };

      it('should follow an npm shim to the cli.js of an older release', () => {
        shim('node_modules\\@anthropic-ai\\claude-code\\cli.js');
        fileSystem.readableFiles.add(`${PACKAGE}\\cli.js`);

        expect(runnable()).toBe(`${PACKAGE}\\cli.js`);
      });

      it('should follow a pnpm shim, which points up and back down', () => {
        shim('', '"%~dp0\\..\\pnpm\\global\\5\\node_modules\\@anthropic-ai\\claude-code\\cli.js"');
        fileSystem.readableFiles.add('C:\\Users\\me\\AppData\\Roaming\\pnpm\\global\\5\\node_modules\\@anthropic-ai\\claude-code\\cli.js');

        expect(runnable()).toBe('C:\\Users\\me\\AppData\\Roaming\\pnpm\\global\\5\\node_modules\\@anthropic-ai\\claude-code\\cli.js');
      });

      it('should follow a shim to the native claude.exe of a recent release when it is a real executable', () => {
        shim('node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe');
        fileSystem.readableFiles.add(`${PACKAGE}\\bin\\claude.exe`);
        fileSystem.fileStarts.set(`${PACKAGE}\\bin\\claude.exe`, MZ);

        expect(runnable()).toBe(`${PACKAGE}\\bin\\claude.exe`);
      });

      it('should not count a shim whose claude.exe is still the placeholder', () => {
        shim('node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe');
        fileSystem.readableFiles.add(`${PACKAGE}\\bin\\claude.exe`);
        fileSystem.fileStarts.set(`${PACKAGE}\\bin\\claude.exe`, PLACEHOLDER);

        expect(runnable()).toBeNull();
      });

      it('should follow a yarn shim to the shim in node_modules/.bin and from there to its target', () => {
        const yarn = 'C:\\Users\\me\\AppData\\Local\\Yarn\\bin';
        const bin = 'C:\\Users\\me\\AppData\\Local\\Yarn\\Data\\global\\node_modules\\.bin';
        fileSystem.addBinary('claude', `${yarn}\\claude.cmd`);
        fileSystem.texts.set(`${yarn}\\claude.cmd`, '@"%~dp0\\..\\Data\\global\\node_modules\\.bin\\claude.cmd" %*');
        fileSystem.texts.set(`${bin}\\claude.cmd`, '"%_prog%" "%dp0%\\..\\@anthropic-ai\\claude-code\\cli.js" %*');
        fileSystem.readableFiles.add('C:\\Users\\me\\AppData\\Local\\Yarn\\Data\\global\\node_modules\\@anthropic-ai\\claude-code\\cli.js');

        expect(runnable()).toBe('C:\\Users\\me\\AppData\\Local\\Yarn\\Data\\global\\node_modules\\@anthropic-ai\\claude-code\\cli.js');
      });

      it('should follow at most three shims', () => {
        fileSystem.addBinary('claude', 'C:\\s\\a.cmd');
        fileSystem.texts.set('C:\\s\\a.cmd', '"%dp0%\\b.cmd"');
        fileSystem.texts.set('C:\\s\\b.cmd', '"%dp0%\\c.cmd"');
        fileSystem.texts.set('C:\\s\\c.cmd', '"%dp0%\\d.cmd"');
        fileSystem.texts.set('C:\\s\\d.cmd', '"%dp0%\\cli.js"');
        fileSystem.readableFiles.add('C:\\s\\cli.js');
        fileSystem.readableFiles.add('C:\\s\\d.cmd');

        expect(runnable()).toBeNull();
      });

      it('should follow a .bat shim too', () => {
        fileSystem.addBinary('claude', 'C:\\s\\claude.bat');
        fileSystem.texts.set('C:\\s\\claude.bat', '"%dp0%\\cli.js"');
        fileSystem.readableFiles.add('C:\\s\\cli.js');

        expect(runnable()).toBe('C:\\s\\cli.js');
      });

      it('should not count a shim whose target does not exist', () => {
        shim('node_modules\\@anthropic-ai\\claude-code\\cli.js');

        expect(runnable()).toBeNull();
      });

      it('should not count a shim with no recognizable target', () => {
        fileSystem.addBinary('claude', `${NPM}\\claude.cmd`);
        fileSystem.texts.set(`${NPM}\\claude.cmd`, '@echo off\r\nclaude-real %*');

        expect(runnable()).toBeNull();
      });

      it('should not count a shim that cannot be read', () => {
        fileSystem.addBinary('claude', `${NPM}\\claude.cmd`);

        expect(runnable()).toBeNull();
      });

      it('should not count a shim whose target is neither a .exe nor a .js', () => {
        shim('node_modules\\claude-code\\bin\\claude.sh');
        fileSystem.readableFiles.add(`${NPM}\\node_modules\\claude-code\\bin\\claude.sh`);

        expect(runnable()).toBeNull();
      });
    });
  });
});
