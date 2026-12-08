import { describe, expect, it } from '@rstest/core';

import { createTestingModule } from '../../../test/testing-module.js';

import { NodeFileLockAdapter } from './adapters/node-file-lock.adapter.js';
import { NodeFileSystemAdapter } from './adapters/node-file-system.adapter.js';
import { NodeLockedFilesAdapter } from './adapters/node-locked-files.adapter.js';
import { IFileLockPort } from './ports/file-lock.port.js';
import { IFileSystemPort } from './ports/file-system.port.js';
import { ILockedFilesPort } from './ports/locked-files.port.js';
import { StorageModule } from './storage.module.js';


describe('StorageModule', () => {
  it('should provide the file lock, the locked files and the file system', async () => {
    const module = await createTestingModule({ imports: [StorageModule] }).compile();

    expect(module.get(IFileLockPort)).toBeInstanceOf(NodeFileLockAdapter);
    expect(module.get(ILockedFilesPort)).toBeInstanceOf(NodeLockedFilesAdapter);
    expect(module.get(IFileSystemPort)).toBeInstanceOf(NodeFileSystemAdapter);
    await module.close();
  });
});
