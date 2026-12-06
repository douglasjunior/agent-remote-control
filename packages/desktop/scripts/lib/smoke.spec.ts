import { join } from 'node:path';

import { runSmoke, smokeEnvironment, waitForHealth } from './smoke.mjs';


describe('smokeEnvironment', () => {
  it('should configure the server through its environment alone, on loopback', () => {
    expect(smokeEnvironment({ resourcesDir: '/res', dataDir: '/tmp/data', workspaceDir: '/tmp/projects', port: 5001 })).toEqual({
      ARC_ENV_FILE: '',
      DATA_DIR: '/tmp/data',
      WORKSPACE_DIR: '/tmp/projects',
      PORT: '5001',
      HOST: '127.0.0.1',
      WEB_STATIC_DIR: join('/res', 'web'),
      ARC_TOOLCHAIN_DIR: join('/res', 'toolchain'),
    });
  });
});

describe('waitForHealth', () => {
  function create(answers: (Error | { ok: boolean; status: number })[]) {
    const sleeps: number[] = [];
    const options = {
      fetch: async () => {
        const answer = answers.shift()!;
        if (answer instanceof Error) {
          throw answer;
        }
        return answer;
      },
      sleep: async (ms: number) => {
        sleeps.push(ms);
      },
      attempts: 3,
      intervalMs: 10,
    };
    return { options, sleeps };
  }

  it('should return once the server answers, waiting between the tries before it', async () => {
    const { options, sleeps } = create([new Error('ECONNREFUSED'), { ok: false, status: 503 }, { ok: true, status: 200 }]);

    await waitForHealth('http://127.0.0.1:1/health', options);

    expect(sleeps).toEqual([10, 10]);
  });

  it('should fail with the last answer when the tries run out', async () => {
    const { options } = create([{ ok: false, status: 503 }, { ok: false, status: 500 }, { ok: false, status: 502 }]);

    await expect(waitForHealth('http://127.0.0.1:1/health', options)).rejects.toThrow('after 3 tries (status 502)');
  });

  it('should name a failure that is not an Error', async () => {
    const options = { fetch: async () => Promise.reject('boom'), sleep: async () => undefined, attempts: 1, intervalMs: 1 };

    await expect(waitForHealth('http://x/health', options)).rejects.toThrow('(boom)');
  });

  it('should say there was no answer when there were no tries', async () => {
    const options = { fetch: async () => ({ ok: true, status: 200 }), sleep: async () => undefined, attempts: 0, intervalMs: 1 };

    await expect(waitForHealth('http://x/health', options)).rejects.toThrow('(no answer)');
  });
});

describe('runSmoke', () => {
  const resourcesDir = join('/res');
  const entry = join(resourcesDir, 'server', 'dist', 'main.js');
  const node = join(resourcesDir, 'toolchain', 'bin', 'node');

  function create(options: { existing?: string[]; healthy?: boolean; exitsWith?: number } = {}) {
    const calls: string[] = [];
    let exit: (code: number | null) => void = () => undefined;
    const exited = new Promise<number | null>((resolve) => {
      exit = resolve;
    });
    const deps = {
      freePort: async () => 5001,
      makeTempDir: async () => '/tmp/arc-smoke',
      removeDir: async (path: string) => {
        calls.push(`remove ${path}`);
      },
      exists: async (path: string) => (options.existing ?? [entry, node]).includes(path),
      start: (command: string, args: string[], launch: { cwd: string; env: Record<string, string> }) => {
        calls.push(`start ${command} ${args.join(' ')} ${launch.cwd} ${launch.env.PORT} ${launch.env.DATA_DIR}`);
        if (options.exitsWith !== undefined) {
          exit(options.exitsWith);
        }
        return {
          exited,
          output: () => 'server output',
          stop: async () => {
            calls.push('stop');
            exit(0);
          },
        };
      },
      fetch: async () => ({ ok: options.healthy ?? true, status: options.healthy === false ? 500 : 200 }),
      sleep: async () => new Promise<void>(resolve => queueMicrotask(resolve)),
      log: (message: string) => calls.push(`log ${message}`),
    };
    return { deps, calls };
  }

  it('should start the staged server with the toolchain Node.js, check /health and clean up', async () => {
    const { deps, calls } = create();

    await runSmoke({ resourcesDir, platform: 'linux', deps });

    expect(calls).toEqual([
      `start ${node} ${entry} ${join(resourcesDir, 'server')} 5001 ${join('/tmp/arc-smoke', 'data')}`,
      'log Starting the staged server on port 5001',
      'log The staged server answered /health',
      'stop',
      'remove /tmp/arc-smoke',
    ]);
  });

  it.each([[[node]], [[entry]]])('should refuse to run before the resources are staged (%j)', async (existing) => {
    const { deps, calls } = create({ existing });

    await expect(runSmoke({ resourcesDir, platform: 'linux', deps })).rejects.toThrow('is missing');
    expect(calls).toEqual([]);
  });

  it('should fail with the output of a server that never answers, and still stop it', async () => {
    const { deps, calls } = create({ healthy: false });

    await expect(runSmoke({ resourcesDir, platform: 'linux', deps, attempts: 2 })).rejects.toThrow('did not answer');
    expect(calls).toContain('log server output');
    expect(calls.slice(-2)).toEqual(['stop', 'remove /tmp/arc-smoke']);
  });

  it('should fail as soon as the server exits', async () => {
    const { deps } = create({ healthy: false, exitsWith: 1 });

    await expect(runSmoke({ resourcesDir, platform: 'linux', deps, attempts: 1000 })).rejects.toThrow('exited with 1 before answering');
  });
});
