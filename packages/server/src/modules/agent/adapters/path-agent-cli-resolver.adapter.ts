import { Inject, Injectable } from '@nestjs/common';
import { win32 } from 'node:path';

import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import { AGENT_CLIS } from '../constants/agent-clis.constant.js';
import type { IAgentCliResolverPort } from '../ports/agent-cli-resolver.port.js';
import { IFileSystemPort } from '../ports/file-system.port.js';


/** A path of an npm, pnpm or yarn `.cmd` shim relative to its folder: `"%dp0%\…"` or `"%~dp0\…"`. */
const SHIM_TARGET = /"%~?dp0%?\\([^"]+)"/gi;

/** A shim that points to another shim, as yarn's global one does, is followed this many times. */
const MAX_SHIM_HOPS = 3;

const WINDOWS_EXECUTABLE_SIGNATURE = [0x4d, 0x5a];

/**
 * Finds each agent's CLI on the `PATH`. The Claude Agent SDK inside the Claude Code bridge runs the path it gets
 * directly, without a shell, so for `claude` the path is the one that can run: an npm shim gives way to its target.
 * The Codex bridge spawns `CODEX_PATH` with a shell on Windows, so a `codex.cmd` shim is used as it is.
 */
@Injectable()
export class PathAgentCliResolverAdapter implements IAgentCliResolverPort {
  constructor(
    @Inject(IFileSystemPort) private readonly fileSystem: IFileSystemPort,
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
  ) {}

  resolve(agentId: string): string | null {
    if (agentId === 'claude') {
      return this.resolveClaude();
    }
    const codexPath = agentId === 'codex' ? this.settings.get('CODEX_PATH') : '';
    if (codexPath && this.fileSystem.isReadableFile(codexPath)) {
      return codexPath;
    }
    for (const binary of AGENT_CLIS[agentId]?.binaries ?? []) {
      const path = this.fileSystem.resolveInPath(binary);
      if (path) {
        return path;
      }
    }
    return null;
  }

  private resolveClaude(): string | null {
    const path = this.fileSystem.resolveInPath('claude');
    if (!path) {
      return null;
    }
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
