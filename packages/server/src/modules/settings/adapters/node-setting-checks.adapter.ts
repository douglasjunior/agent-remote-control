import { Injectable } from '@nestjs/common';
import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { createServer } from 'node:net';
import { dirname, isAbsolute, relative, resolve } from 'node:path';

import { DataDirectoryService } from '../../paths/services/data-directory.service.js';
import { ServerEnvironmentService } from '../../paths/services/server-environment.service.js';
import type { ISettingChecksPort } from '../ports/setting-checks.port.js';


/** Folders of the system that never hold projects; the folders inside them are refused too, except the user's own. */
const SYSTEM_FOLDERS = ['/', '/Applications', '/System', '/Library', '/bin', '/sbin', '/usr', '/etc', '/var', '/opt', '/proc', '/sys', '/dev', '/boot', 'C:\\', 'C:\\Windows', 'C:\\Program Files', 'C:\\Program Files (x86)', 'C:\\ProgramData'];
/** Only the folder itself is refused: the user's projects live under them. */
const SYSTEM_ROOTS = new Set(['/', 'C:\\', '/Users', '/home', 'C:\\Users']);

@Injectable()
export class NodeSettingChecksAdapter implements ISettingChecksPort {
  constructor(
    private readonly dataDirectory: DataDirectoryService,
    private readonly environment: ServerEnvironmentService,
  ) {}

  async projectsFolderProblem(path: string): Promise<string | null> {
    const folder = resolve(path);
    if (!isAbsolute(path)) {
      return 'Use the full path of a folder';
    }
    if (this.isSystemFolder(folder)) {
      return 'This is a folder of the system. Choose a folder of your own, such as one in your home folder';
    }
    const appFolders = [this.dataDirectory.resolve(), ...this.resourcesFolder()];
    if (appFolders.some(appFolder => this.isInside(folder, appFolder))) {
      return 'This folder belongs to ARC itself. Choose a folder of your own';
    }
    return await this.canCreate(folder) ? null : 'ARC cannot create or write to this folder. Choose a folder you can write to';
  }

  isPortFree(port: number): Promise<boolean> {
    return new Promise((done) => {
      const server = createServer();
      server.once('error', () => done(false));
      server.listen(port, this.environment.host(), () => server.close(() => done(true)));
    });
  }

  /** The folder is one to write to, or the nearest folder that exists on its way is, so the server can create it when it starts. */
  private async canCreate(folder: string): Promise<boolean> {
    for (let current = folder; ; current = dirname(current)) {
      const found = await stat(current).catch(() => undefined);
      if (found) {
        return found.isDirectory() && await access(current, constants.W_OK).then(() => true, () => false);
      }
    }
  }

  /** The folder that holds the desktop app's bundled resources, the parent of `ARC_TOOLCHAIN_DIR`. */
  private resourcesFolder(): string[] {
    const toolchain = process.env.ARC_TOOLCHAIN_DIR?.trim();
    return toolchain ? [dirname(resolve(toolchain))] : [];
  }

  private isSystemFolder(folder: string): boolean {
    const normalized = folder.toLowerCase();
    return [...SYSTEM_ROOTS].some(root => normalized === root.toLowerCase())
      || SYSTEM_FOLDERS.filter(system => !SYSTEM_ROOTS.has(system)).some(system => this.isInside(normalized, system.toLowerCase()));
  }

  private isInside(folder: string, parent: string): boolean {
    const path = relative(parent, folder);
    return path === '' || (!path.startsWith('..') && !isAbsolute(path));
  }
}
