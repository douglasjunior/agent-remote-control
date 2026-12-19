import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core';

import { NodeFileSystemAdapter } from './node-file-system.adapter.js';


function enoent(): NodeJS.ErrnoException {
  const error = new Error(
    'ENOENT: no such file or directory',
  ) as NodeJS.ErrnoException;
  error.code = 'ENOENT';
  return error;
}

rs.mock('node:fs', () => ({
  accessSync: rs.fn(),
  closeSync: rs.fn(),
  constants: { R_OK: 4 },
  existsSync: rs.fn(),
  openSync: rs.fn(),
  readFileSync: rs.fn(),
  readSync: rs.fn(),
  statSync: rs.fn(),
}));

rs.mock('node:fs/promises', () => ({
  chmod: rs.fn(),
  mkdir: rs.fn(),
  readFile: rs.fn(),
  writeFile: rs.fn(),
  rm: rs.fn(),
}));

const { accessSync, closeSync, existsSync, openSync, readFileSync, readSync, statSync } =
  await import('node:fs');
const { chmod, mkdir, readFile, rm, writeFile } = await import('node:fs/promises');

describe('NodeFileSystemAdapter', () => {
  let debugSpy: ReturnType<typeof rs.spyOn>;

  beforeEach(() => {
    debugSpy = rs.spyOn(Logger.prototype, 'debug').mockImplementation(rs.fn());
  });

  afterEach(() => {
    debugSpy.mockRestore();
  });

  describe('isInPath', () => {
    const originalPath = process.env.PATH;

    beforeEach(() => {
      rs.mocked(existsSync).mockReset();
      process.env.PATH = '/usr/local/bin:/usr/bin';
    });

    afterEach(() => {
      process.env.PATH = originalPath;
    });

    it('should return true when the binary exists in any PATH directory', () => {
      rs.mocked(existsSync).mockImplementation(
        path => path === '/usr/local/bin/agy',
      );

      const adapter = new NodeFileSystemAdapter();

      expect(adapter.isInPath('agy')).toBe(true);
    });

    it('should return false when the binary is not found in any PATH directory', () => {
      rs.mocked(existsSync).mockReturnValue(false);

      const adapter = new NodeFileSystemAdapter();

      expect(adapter.isInPath('inexistent-binary')).toBe(false);
    });

    it('should ignore empty PATH segments', () => {
      process.env.PATH = ':/usr/local/bin::';
      rs.mocked(existsSync).mockImplementation(
        path => path === '/usr/local/bin/agy',
      );

      const adapter = new NodeFileSystemAdapter();

      expect(adapter.isInPath('agy')).toBe(true);
    });

    it('should fall back to an empty PATH when the env var is missing', () => {
      delete process.env.PATH;
      rs.mocked(existsSync).mockReturnValue(false);

      const adapter = new NodeFileSystemAdapter();

      expect(adapter.isInPath('agy')).toBe(false);
      expect(existsSync).not.toHaveBeenCalled();
    });

    it('should probe each PATHEXT extension when running on Windows', () => {
      const originalPlatform = process.platform;
      const originalPathExt = process.env.PATHEXT;
      Object.defineProperty(process, 'platform', {
        value: 'win32',
        configurable: true,
      });
      process.env.PATH = '/win-bin';
      process.env.PATHEXT = '.EXE;.CMD';
      rs.mocked(existsSync).mockImplementation(
        path => path === '/win-bin/agy.CMD',
      );

      try {
        const adapter = new NodeFileSystemAdapter();
        expect(adapter.isInPath('agy')).toBe(true);
      } finally {
        Object.defineProperty(process, 'platform', {
          value: originalPlatform,
          configurable: true,
        });
        process.env.PATHEXT = originalPathExt;
      }
    });

    it('should fall back to the default PATHEXT list when the env var is missing on Windows', () => {
      const originalPlatform = process.platform;
      const originalPathExt = process.env.PATHEXT;
      Object.defineProperty(process, 'platform', {
        value: 'win32',
        configurable: true,
      });
      process.env.PATH = '/win-bin';
      delete process.env.PATHEXT;
      rs.mocked(existsSync).mockImplementation(
        path => path === '/win-bin/agy.COM',
      );

      try {
        const adapter = new NodeFileSystemAdapter();
        expect(adapter.isInPath('agy')).toBe(true);
      } finally {
        Object.defineProperty(process, 'platform', {
          value: originalPlatform,
          configurable: true,
        });
        if (originalPathExt !== undefined)
          process.env.PATHEXT = originalPathExt;
      }
    });
  });

  describe('resolveInPath', () => {
    const originalPath = process.env.PATH;

    beforeEach(() => {
      rs.mocked(existsSync).mockReset();
      process.env.PATH = '/usr/local/bin:/usr/bin';
    });

    afterEach(() => {
      process.env.PATH = originalPath;
    });

    it('should return the absolute path of the first PATH directory that contains the binary', () => {
      rs.mocked(existsSync).mockImplementation(
        path => path === '/usr/bin/agy',
      );

      const adapter = new NodeFileSystemAdapter();

      expect(adapter.resolveInPath('agy')).toBe('/usr/bin/agy');
    });

    it('should return null when the binary is not found in any PATH directory', () => {
      rs.mocked(existsSync).mockReturnValue(false);

      const adapter = new NodeFileSystemAdapter();

      expect(adapter.resolveInPath('inexistent-binary')).toBeNull();
    });

    it('should resolve the path with the matching PATHEXT extension on Windows', () => {
      const originalPlatform = process.platform;
      const originalPathExt = process.env.PATHEXT;
      Object.defineProperty(process, 'platform', {
        value: 'win32',
        configurable: true,
      });
      process.env.PATH = '/win-bin';
      process.env.PATHEXT = '.EXE;.CMD';
      rs.mocked(existsSync).mockImplementation(
        path => path === '/win-bin/agy.CMD',
      );

      try {
        const adapter = new NodeFileSystemAdapter();
        expect(adapter.resolveInPath('agy')).toBe('/win-bin/agy.CMD');
      } finally {
        Object.defineProperty(process, 'platform', {
          value: originalPlatform,
          configurable: true,
        });
        process.env.PATHEXT = originalPathExt;
      }
    });
  });

  describe('isReadableFile', () => {
    it('should return true when the path is readable and is a file', () => {
      rs.mocked(accessSync).mockReturnValueOnce(undefined);
      rs.mocked(statSync).mockReturnValueOnce({
        isFile: () => true,
      } as ReturnType<typeof statSync>);

      const adapter = new NodeFileSystemAdapter();

      expect(adapter.isReadableFile('/repo/file.txt')).toBe(true);
    });

    it('should return false when the path exists but is not a file', () => {
      rs.mocked(accessSync).mockReturnValueOnce(undefined);
      rs.mocked(statSync).mockReturnValueOnce({
        isFile: () => false,
      } as ReturnType<typeof statSync>);

      const adapter = new NodeFileSystemAdapter();

      expect(adapter.isReadableFile('/repo/dir')).toBe(false);
    });

    it('should return false without logging when the path does not exist (ENOENT)', () => {
      rs.mocked(accessSync).mockImplementationOnce(() => {
        throw enoent();
      });

      const adapter = new NodeFileSystemAdapter();

      expect(adapter.isReadableFile('/missing.txt')).toBe(false);
      expect(debugSpy).not.toHaveBeenCalled();
    });

    it('should return false and log when accessSync throws a non-ENOENT error', () => {
      rs.mocked(accessSync).mockImplementationOnce(() => {
        throw new Error('EACCES');
      });

      const adapter = new NodeFileSystemAdapter();

      expect(adapter.isReadableFile('/forbidden.txt')).toBe(false);
      expect(debugSpy).toHaveBeenCalledWith(
        'is_readable_file_failed: /forbidden.txt',
      );
    });
  });

  describe('readText', () => {
    it('should return the raw text content of the file', async () => {
      rs.mocked(readFile).mockResolvedValueOnce('# Content\n');

      const adapter = new NodeFileSystemAdapter();
      const result = await adapter.readText('/repo/file.md');

      expect(result).toBe('# Content\n');
      expect(readFile).toHaveBeenCalledWith('/repo/file.md', 'utf-8');
    });

    it('should return null without logging when the file does not exist (ENOENT)', async () => {
      rs.mocked(readFile).mockRejectedValueOnce(enoent());

      const adapter = new NodeFileSystemAdapter();

      expect(await adapter.readText('/missing.md')).toBeNull();
      expect(debugSpy).not.toHaveBeenCalled();
    });

    it('should return null and log when readFile throws a non-ENOENT error', async () => {
      rs.mocked(readFile).mockRejectedValueOnce(new Error('EACCES'));

      const adapter = new NodeFileSystemAdapter();

      expect(await adapter.readText('/forbidden.md')).toBeNull();
      expect(debugSpy).toHaveBeenCalledWith('read_text_failed: /forbidden.md');
    });
  });

  describe('readTextSync', () => {
    it('should return the text content of the file', () => {
      rs.mocked(readFileSync).mockReturnValueOnce('@echo off\n');

      expect(new NodeFileSystemAdapter().readTextSync('/npm/claude.cmd')).toBe('@echo off\n');
      expect(readFileSync).toHaveBeenCalledWith('/npm/claude.cmd', 'utf-8');
    });

    it('should return null without logging when the file does not exist (ENOENT)', () => {
      rs.mocked(readFileSync).mockImplementationOnce(() => {
        throw enoent();
      });

      expect(new NodeFileSystemAdapter().readTextSync('/missing.cmd')).toBeNull();
      expect(debugSpy).not.toHaveBeenCalled();
    });

    it('should return null and log when the read fails for another reason', () => {
      rs.mocked(readFileSync).mockImplementationOnce(() => {
        throw new Error('EACCES');
      });

      expect(new NodeFileSystemAdapter().readTextSync('/forbidden.cmd')).toBeNull();
      expect(debugSpy).toHaveBeenCalledWith('read_text_sync_failed: /forbidden.cmd');
    });
  });

  describe('readFileStart', () => {
    it('should return only the bytes the read filled and close the file', () => {
      rs.mocked(openSync).mockReturnValueOnce(7);
      rs.mocked(readSync).mockImplementationOnce((_descriptor, buffer) => {
        (buffer as Buffer).write('MZ');
        return 2;
      });

      const start = new NodeFileSystemAdapter().readFileStart('/npm/claude.exe', 2);

      expect([...start]).toEqual([0x4d, 0x5a]);
      expect(readSync).toHaveBeenCalledWith(7, expect.any(Buffer), 0, 2, 0);
      expect(closeSync).toHaveBeenCalledWith(7);
    });

    it('should close the file and return nothing when the read fails', () => {
      rs.mocked(openSync).mockReturnValueOnce(8);
      rs.mocked(readSync).mockImplementationOnce(() => {
        throw new Error('EIO');
      });

      expect(new NodeFileSystemAdapter().readFileStart('/bad.exe', 2)).toHaveLength(0);
      expect(closeSync).toHaveBeenCalledWith(8);
      expect(debugSpy).toHaveBeenCalledWith('read_file_start_failed: /bad.exe');
    });

    it('should return nothing without logging when the file does not exist (ENOENT)', () => {
      rs.mocked(openSync).mockImplementationOnce(() => {
        throw enoent();
      });

      expect(new NodeFileSystemAdapter().readFileStart('/missing.exe', 2)).toHaveLength(0);
      expect(debugSpy).not.toHaveBeenCalled();
    });
  });

  describe('writeExecutable', () => {
    it('should write the file and mark it executable', async () => {
      rs.mocked(mkdir).mockResolvedValueOnce(undefined);
      rs.mocked(writeFile).mockResolvedValueOnce(undefined);
      rs.mocked(chmod).mockResolvedValueOnce(undefined);

      await new NodeFileSystemAdapter().writeExecutable('/tmp/openers/xdg-open', '#!/bin/sh\nexit 0\n');

      expect(mkdir).toHaveBeenCalledWith('/tmp/openers', { recursive: true });
      expect(writeFile).toHaveBeenCalledWith('/tmp/openers/xdg-open', '#!/bin/sh\nexit 0\n');
      expect(chmod).toHaveBeenCalledWith('/tmp/openers/xdg-open', 0o755);
    });
  });

  describe('restrictToOwner', () => {
    let warnSpy: ReturnType<typeof rs.spyOn>;

    function errno(code: string): NodeJS.ErrnoException {
      const error = new Error(code) as NodeJS.ErrnoException;
      error.code = code;
      return error;
    }

    beforeEach(() => {
      rs.mocked(chmod).mockReset();
      rs.mocked(mkdir).mockReset();
      rs.mocked(writeFile).mockReset();
      warnSpy = rs.spyOn(Logger.prototype, 'warn').mockImplementation(rs.fn());
    });

    afterEach(() => {
      warnSpy.mockRestore();
    });

    it('should create a directory with its parents and set it to the owner alone', async () => {
      await new NodeFileSystemAdapter().restrictToOwner([{ path: '/data/arc', kind: 'directory', create: true }]);

      expect(mkdir).toHaveBeenCalledWith('/data/arc', { recursive: true, mode: 0o700 });
      expect(chmod).toHaveBeenCalledWith('/data/arc', 0o700);
    });

    it('should create a missing file empty without truncating an existing one and set it to the owner alone', async () => {
      await new NodeFileSystemAdapter().restrictToOwner([{ path: '/data/arc.sqlite', kind: 'file', create: true }]);

      expect(writeFile).toHaveBeenCalledWith('/data/arc.sqlite', '', { flag: 'a', mode: 0o600 });
      expect(chmod).toHaveBeenCalledWith('/data/arc.sqlite', 0o600);
    });

    it('should tighten an existing entry without creating it', async () => {
      await new NodeFileSystemAdapter().restrictToOwner([
        { path: '/data/dir', kind: 'directory', create: false },
        { path: '/data/arc.sqlite-wal', kind: 'file', create: false },
      ]);

      expect(mkdir).not.toHaveBeenCalled();
      expect(writeFile).not.toHaveBeenCalled();
      expect(chmod).toHaveBeenNthCalledWith(1, '/data/dir', 0o700);
      expect(chmod).toHaveBeenNthCalledWith(2, '/data/arc.sqlite-wal', 0o600);
    });

    it('should skip silently an entry that does not exist and is not created', async () => {
      rs.mocked(chmod).mockRejectedValueOnce(enoent());

      await new NodeFileSystemAdapter().restrictToOwner([
        { path: '/data/arc.sqlite-shm', kind: 'file', create: false },
        { path: '/data/next', kind: 'file', create: false },
      ]);

      expect(warnSpy).not.toHaveBeenCalled();
      expect(chmod).toHaveBeenCalledWith('/data/next', 0o600);
    });

    it.each(['EPERM', 'EROFS'])('should warn naming the path on %s and go on with the next entry', async (code) => {
      rs.mocked(chmod).mockRejectedValueOnce(errno(code));

      await new NodeFileSystemAdapter().restrictToOwner([
        { path: '/data/refused', kind: 'directory', create: false },
        { path: '/data/next', kind: 'file', create: false },
      ]);

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(String(warnSpy.mock.calls[0][0])).toContain('/data/refused');
      expect(chmod).toHaveBeenCalledWith('/data/next', 0o600);
    });

    it('should reject on any other error', async () => {
      rs.mocked(chmod).mockRejectedValueOnce(errno('EIO'));

      await expect(new NodeFileSystemAdapter().restrictToOwner([{ path: '/data', kind: 'directory', create: false }])).rejects.toThrow('EIO');
    });

    it('should change nothing on Windows', async () => {
      const originalPlatform = process.platform;
      Object.defineProperty(process, 'platform', { value: 'win32' });
      try {
        await new NodeFileSystemAdapter().restrictToOwner([{ path: 'C:\\data', kind: 'directory', create: true }]);
      } finally {
        Object.defineProperty(process, 'platform', { value: originalPlatform });
      }

      expect(mkdir).not.toHaveBeenCalled();
      expect(writeFile).not.toHaveBeenCalled();
      expect(chmod).not.toHaveBeenCalled();
    });
  });

  describe('deleteFile', () => {
    it('should remove the file forcing a no-op when it does not exist', async () => {
      rs.mocked(rm).mockResolvedValueOnce(undefined);

      const adapter = new NodeFileSystemAdapter();
      await adapter.deleteFile('/repo/state.json');

      expect(rm).toHaveBeenCalledWith('/repo/state.json', { force: true });
    });
  });

  describe('joinPath', () => {
    it('should join segments using the platform separator', () => {
      const adapter = new NodeFileSystemAdapter();

      expect(adapter.joinPath('a', 'b', 'c')).toBe('a/b/c');
    });
  });
});
