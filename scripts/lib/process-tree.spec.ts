import { killProcessTree } from './process-tree.mjs';


function createHost(platform: NodeJS.Platform, failure?: Error) {
  const calls: string[] = [];
  return {
    calls,
    host: {
      platform,
      kill: (pid: number, signal: NodeJS.Signals) => {
        calls.push(`kill ${pid} ${signal}`);
        if (failure) throw failure;
      },
      taskkill: (args: string[]) => {
        calls.push(`taskkill ${args.join(' ')}`);
        if (failure) throw failure;
      },
    },
  };
}

describe('killProcessTree', () => {
  it('should signal the process group of a process that leads one', () => {
    const { host, calls } = createHost('linux');

    killProcessTree(42, host);

    expect(calls).toEqual(['kill -42 SIGTERM']);
  });

  it('should send the signal it is given', () => {
    const { host, calls } = createHost('darwin');

    killProcessTree(42, host, 'SIGKILL');

    expect(calls).toEqual(['kill -42 SIGKILL']);
  });

  it('should end the whole tree with taskkill on Windows', () => {
    const { host, calls } = createHost('win32');

    killProcessTree(42, host);

    expect(calls).toEqual(['taskkill /PID 42 /T /F']);
  });

  it('should ignore a tree that is already gone', () => {
    const { host } = createHost('linux', Object.assign(new Error('no such process'), { code: 'ESRCH' }));

    expect(() => killProcessTree(42, host)).not.toThrow();
  });

  it.each(['linux', 'win32'] as const)('should let any other failure on %s surface', (platform) => {
    const { host } = createHost(platform, Object.assign(new Error('not permitted'), { code: 'EPERM' }));

    expect(() => killProcessTree(42, host)).toThrow('not permitted');
  });
});
