import { serverPort, waitForServer } from './dev-server.mjs';


const missingFile = () => Object.assign(new Error('no such file'), { code: 'ENOENT' });

describe('serverPort', () => {
  it('should take the port of the environment first', () => {
    const readFile = rs.fn(() => 'PORT=4000');

    expect(serverPort({ env: { PORT: '5000' }, readFile })).toBe('5000');
    expect(readFile).not.toHaveBeenCalled();
  });

  it('should take the port of .env, which it reads without loading it into the environment', () => {
    const env = {};

    expect(serverPort({ env, readFile: () => 'HOME_DIR=$HOME/x\nPORT=4000\n' })).toBe('4000');
    expect(env).toEqual({});
  });

  it('should use the default port when .env has none, or does not exist', () => {
    expect(serverPort({ env: {}, readFile: () => 'OTHER=1' })).toBe('3000');
    expect(serverPort({
      env: {},
      readFile: () => {
        throw missingFile();
      },
    })).toBe('3000');
  });

  it('should fail loudly when .env cannot be read, instead of falling back to the default', () => {
    const denied = Object.assign(new Error('permission denied'), { code: 'EACCES' });

    expect(() => serverPort({
      env: {},
      readFile: () => {
        throw denied;
      },
    })).toThrow('Could not read .env: permission denied');
    expect(() => serverPort({
      env: {},
      readFile: () => {
        throw 'odd';
      },
    })).toThrow('Could not read .env: odd');
  });

  it('should fail loudly when .env cannot be parsed', () => {
    expect(() => serverPort({ env: {}, readFile: () => ({}) as unknown as string })).toThrow(/Could not parse \.env/);
  });
});

describe('waitForServer', () => {
  const never = () => false;

  it('should resolve once the server answers ok, polling until then', async () => {
    const answers = [Promise.reject(new Error('ECONNREFUSED')), Promise.resolve({ ok: false }), Promise.resolve({ ok: true })];
    const fetch = rs.fn(() => answers.shift()!);
    const sleep = rs.fn(async () => undefined);

    await waitForServer('http://localhost:3000/health', { fetch, sleep, cancelled: never });

    expect(fetch).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(500);
  });

  it('should fail with a clear error once the deadline passes without an answer', async () => {
    const fetch = rs.fn(async () => ({ ok: false }));
    const sleep = rs.fn(async () => undefined);

    await expect(waitForServer('http://localhost:3000/health', { fetch, sleep, cancelled: never }, { timeoutMs: 2_000, intervalMs: 500 }))
      .rejects.toThrow('The server did not answer http://localhost:3000/health within 2 s.');
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it('should stop quietly when the wait is cancelled', async () => {
    const fetch = rs.fn(async () => ({ ok: false }));

    await expect(waitForServer('http://localhost:3000/health', { fetch, sleep: async () => undefined, cancelled: () => true })).resolves.toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });
});
