import { access, constants, mkdir, stat } from 'node:fs/promises';

import { IFolderFileSystem } from './projects-folder.js';


export class NodeFolderFileSystem implements IFolderFileSystem {
  async ensure(path: string): Promise<void> {
    await mkdir(path, { recursive: true });
  }

  async assertWritable(path: string): Promise<void> {
    await access(path, constants.W_OK);
  }

  async isDirectory(path: string): Promise<boolean> {
    try {
      return (await stat(path)).isDirectory();
    } catch {
      return false;
    }
  }
}
