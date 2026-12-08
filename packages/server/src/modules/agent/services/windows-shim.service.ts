import { Inject, Injectable } from '@nestjs/common';
import { win32 } from 'node:path';

import { IFileSystemPort } from '../../storage/ports/file-system.port.js';


/** A path of an npm, pnpm or yarn `.cmd` shim relative to its folder: `"%dp0%\…"` or `"%~dp0\…"`. */
const SHIM_TARGET = /"%~?dp0%?\\([^"]+)"/gi;

/** A shim that points to another shim, as yarn's global one does, is followed this many times. */
const MAX_SHIM_HOPS = 3;

const WINDOWS_EXECUTABLE_SIGNATURE = [0x4d, 0x5a];

/**
 * Turns the path of a CLI found on the `PATH` into one a process can run without a shell. An npm, pnpm or yarn `.cmd`
 * shim gives way to its target (the `.exe` or the `cli.js` it starts), and a `.exe` must be a real executable. Any
 * other path runs as it is.
 */
@Injectable()
export class WindowsShimService {
  constructor(@Inject(IFileSystemPort) private readonly fileSystem: IFileSystemPort) {}

  /** `null` when the shim has no target that can run, or the executable is not one. */
  runnable(path: string): string | null {
    if (this.isShim(path)) {
      return this.followShim(path);
    }
    if (this.isExecutable(path)) {
      return this.hasWindowsSignature(path) ? path : null;
    }
    return path;
  }

  private followShim(shim: string): string | null {
    let target = shim;
    for (let hop = 0; hop < MAX_SHIM_HOPS && this.isShim(target); hop++) {
      const text = this.fileSystem.readTextSync(target);
      const relative = text ? [...text.matchAll(SHIM_TARGET)].at(-1)?.[1] : undefined;
      if (!relative) {
        return null;
      }
      target = win32.join(win32.dirname(target), relative);
    }
    if (this.isShim(target) || !this.fileSystem.isReadableFile(target)) {
      return null;
    }
    if (this.isExecutable(target)) {
      return this.hasWindowsSignature(target) ? target : null;
    }
    return /\.js$/i.test(target) ? target : null;
  }

  private isShim(path: string): boolean {
    return /\.(?:cmd|bat)$/i.test(path);
  }

  private isExecutable(path: string): boolean {
    return /\.exe$/i.test(path);
  }

  /** The npm package ships `bin/claude.exe` as a text placeholder that its postinstall script replaces. */
  private hasWindowsSignature(path: string): boolean {
    const start = this.fileSystem.readFileStart(path, WINDOWS_EXECUTABLE_SIGNATURE.length);
    return WINDOWS_EXECUTABLE_SIGNATURE.every((byte, index) => start[index] === byte);
  }
}
