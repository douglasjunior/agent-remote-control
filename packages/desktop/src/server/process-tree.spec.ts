import { IProcessTreeHost, killProcessTree } from './process-tree.js';


function createHost(platform: NodeJS.Platform, failure?: Error) {
  const calls: string[] = [];
  const host: IProcessTreeHost = {
    platform,
    kill: (pid, signal) => {
      calls.push(`kill ${pid} ${signal}`);
      if (failure) {
        throw failure;
      }
    },
    taskkill: async (args) => {
      calls.push(`taskkill ${args.join(' ')}`);
      if (failure) {
        throw failure;
      }
    },
  };
  return { calls, host };
}

describe('killProcessTree', () => {
  it.each(['linux', 'darwin'] as const)('should kill the process group on %s', async (platform) => {
    const { calls, host } = createHost(platform);

    await killProcessTree(42, host);

    expect(calls).toEqual(['kill -42 SIGKILL']);
  });

  it('should end the tree with taskkill on Windows', async () => {
    const { calls, host } = createHost('win32');

    await killProcessTree(42, host);

    expect(calls).toEqual(['taskkill /PID 42 /T /F']);
  });

  it.each(['linux', 'win32'] as const)('should ignore a tree that is already gone on %s', async (platform) => {
    const { host } = createHost(platform, new Error('gone'));

    await expect(killProcessTree(42, host)).resolves.toBeUndefined();
  });
});
