import { spawn } from 'node:child_process';


import { useTemporaryDataDir } from '../../../test/temporary-data-dir.js';
import { createTestingModule } from '../../../test/testing-module.js';

import { LoginShellSourceAdapter } from './adapters/login-shell-source.adapter.js';
import { ManagedProcessRunnerAdapter } from './adapters/managed-process-runner.adapter.js';
import { WindowsRegistryShellSourceAdapter } from './adapters/windows-registry-shell-source.adapter.js';
import { ChildProcessesModule } from './child-processes.module.js';
import { IChildEnvironmentPort } from './ports/child-environment.port.js';
import { IChildProcessRegistryPort } from './ports/child-process-registry.port.js';
import { IChildSpawnerPort } from './ports/child-spawner.port.js';
import { IProcessRunnerPort } from './ports/process-runner.port.js';
import { IUserShellSourcePort } from './ports/user-shell-source.port.js';
import { IUserShellPort } from './ports/user-shell.port.js';
import { ChildEnvironmentService } from './services/child-environment.service.js';
import { ChildProcessRegistryService } from './services/child-process-registry.service.js';
import { ChildSpawnerService } from './services/child-spawner.service.js';
import { UserShellService } from './services/user-shell.service.js';


const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** A parent that starts a grandchild of its own and prints the grandchild's pid, both running until killed. */
const PARENT = `
const { spawn } = require('node:child_process');
const grandchild = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
process.stdout.write('grandchild=' + grandchild.pid + '\\n');
setInterval(() => {}, 1000);
`;

/** The same parent, whose grandchild ignores `SIGTERM` the way a dev server or a bundler can. */
const PARENT_WITH_STUBBORN_GRANDCHILD = PARENT.replace(
  `'setInterval(() => {}, 1000)'`,
  `'process.on(\\'SIGTERM\\', () => {}); setInterval(() => {}, 1000)'`,
);

describe('ChildProcessesModule', () => {
  useTemporaryDataDir();

  it('should provide the environment builder, the registry, the spawner and the process runner', async () => {
    const module = await createTestingModule({ imports: [ChildProcessesModule] }).compile();

    expect(module.get(IChildEnvironmentPort)).toBeInstanceOf(ChildEnvironmentService);
    expect(module.get(IChildProcessRegistryPort)).toBeInstanceOf(ChildProcessRegistryService);
    expect(module.get(IChildSpawnerPort)).toBeInstanceOf(ChildSpawnerService);
    expect(module.get(IProcessRunnerPort)).toBeInstanceOf(ManagedProcessRunnerAdapter);
    expect(module.get(IUserShellPort)).toBeInstanceOf(UserShellService);
    await module.close();
  });

  it.each([
    ['linux', LoginShellSourceAdapter],
    ['darwin', LoginShellSourceAdapter],
    ['win32', WindowsRegistryShellSourceAdapter],
  ])('should read the user shell on %s with the matching source', async (name, source) => {
    const platform = process.platform;
    Object.defineProperty(process, 'platform', { value: name });
    try {
      const module = await createTestingModule({ imports: [ChildProcessesModule] }).compile();
      expect(module.get(IUserShellSourcePort)).toBeInstanceOf(source);
      await module.close();
    } finally {
      Object.defineProperty(process, 'platform', { value: platform });
    }
  });

  (process.platform === 'win32' ? it.skip : it)('should end a registered child and the processes it started when the application closes', async () => {
    const module = await createTestingModule({ imports: [ChildProcessesModule] }).compile();
    await module.init();
    const child = spawn(process.execPath, ['-e', PARENT], { stdio: ['ignore', 'pipe', 'ignore'], detached: true });
    module.get<IChildProcessRegistryPort>(IChildProcessRegistryPort).register(child, { leadsGroup: true });
    const grandchild = await new Promise<number>((resolve) => {
      child.stdout.on('data', (chunk: Buffer) => {
        const match = /grandchild=(\d+)/.exec(chunk.toString('utf8'));
        if (match) {
          resolve(Number(match[1]));
        }
      });
    });
    expect(isAlive(child.pid!)).toBe(true);
    expect(isAlive(grandchild)).toBe(true);

    await module.close();

    expect(isAlive(child.pid!)).toBe(false);
    await rs.waitFor(() => expect(isAlive(grandchild)).toBe(false), { timeout: 5_000 });
  });

  (process.platform === 'win32' ? it.skip : it)('should end a child the spawner started as a group leader, with what it started, when the application closes', async () => {
    const module = await createTestingModule({ imports: [ChildProcessesModule] }).compile();
    await module.init();
    const spawner = module.get<IChildSpawnerPort>(IChildSpawnerPort);
    const child = spawner.spawn(process.execPath, ['-e', PARENT], { stdio: ['ignore', 'pipe', 'ignore'] });
    const grandchild = await new Promise<number>((resolve) => {
      child.stdout!.on('data', (chunk: Buffer) => {
        const match = /grandchild=(\d+)/.exec(chunk.toString('utf8'));
        if (match) {
          resolve(Number(match[1]));
        }
      });
    });
    expect(process.kill(-child.pid!, 0)).toBe(true);

    await module.close();

    expect(isAlive(child.pid!)).toBe(false);
    await rs.waitFor(() => expect(isAlive(grandchild)).toBe(false), { timeout: 5_000 });
  });

  (process.platform === 'win32' ? it.skip : it)('should kill a descendant that ignores SIGTERM before the application closes', { timeout: 20_000 }, async () => {
    const module = await createTestingModule({ imports: [ChildProcessesModule] }).compile();
    await module.init();
    const child = spawn(process.execPath, ['-e', PARENT_WITH_STUBBORN_GRANDCHILD], { stdio: ['ignore', 'pipe', 'ignore'], detached: true });
    module.get<IChildProcessRegistryPort>(IChildProcessRegistryPort).register(child, { leadsGroup: true });
    const grandchild = await new Promise<number>((resolve) => {
      child.stdout.on('data', (chunk: Buffer) => {
        const match = /grandchild=(\d+)/.exec(chunk.toString('utf8'));
        if (match) {
          resolve(Number(match[1]));
        }
      });
    });
    await rs.waitFor(() => expect(isAlive(grandchild)).toBe(true));

    await module.close();

    expect(isAlive(child.pid!)).toBe(false);
    expect(isAlive(grandchild)).toBe(false);
  });
});
