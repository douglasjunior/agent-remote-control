import { Logger } from '@nestjs/common';

import { WindowsRegistryShellSourceAdapter } from './windows-registry-shell-source.adapter.js';


type Callback = (error: Error | null, stdout: string) => void;
let answer: { error: Error | null; stdout: string };

rs.mock('node:child_process', () => ({
  execFile: rs.fn((_file: string, _args: string[], _options: unknown, callback: Callback) => {
    callback(answer.error, answer.stdout);
  }),
}));

const { execFile } = await import('node:child_process');
const execFileMock = rs.mocked(execFile);

describe('WindowsRegistryShellSourceAdapter', () => {
  const adapter = new WindowsRegistryShellSourceAdapter();
  let warn: ReturnType<typeof rs.spyOn>;

  beforeEach(() => {
    warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    execFileMock.mockClear();
    rs.unstubAllEnvs();
    rs.restoreAllMocks();
  });

  it('should join the machine Path and the user Path, expanding variables with user over machine over the process', async () => {
    rs.stubEnv('SystemRoot', 'C:\\Windows');
    rs.stubEnv('TOOLS', 'C:\\FromProcess');
    answer = {
      error: null,
      stdout: JSON.stringify({
        machine: { Path: '%SystemRoot%\\system32;%TOOLS%\\bin', TOOLS: 'C:\\FromMachine', NUMBER: 1 },
        user: { PATH: '%USERPROFILE%\\.local\\bin;%MISSING%\\x', USERPROFILE: 'C:\\Users\\Zoë', tools: '%USERPROFILE%\\tools' },
      }),
    };

    await expect(adapter.read()).resolves.toEqual({
      variables: { PATH: 'C:\\Windows\\system32;C:\\Users\\Zoë\\tools\\bin;C:\\Users\\Zoë\\.local\\bin;%MISSING%\\x' },
      commandShell: null,
      problem: null,
    });
    expect(adapter.windows).toBe(true);
    const [file, args, options] = execFileMock.mock.calls[0];
    expect(file).toBe('powershell.exe');
    expect(args).toContain('-EncodedCommand');
    expect(options).toMatchObject({ timeout: 5_000, windowsHide: true });
  });

  it('should take an empty Path where a scope has none', async () => {
    answer = { error: null, stdout: JSON.stringify({ user: { Path: 'C:\\bin' } }) };

    await expect(adapter.read()).resolves.toMatchObject({ variables: { PATH: 'C:\\bin' } });
  });

  it('should read no variables when PowerShell fails or prints no JSON', async () => {
    const none = { variables: null, commandShell: null, problem: null };
    answer = { error: new Error('timed out'), stdout: '' };
    await expect(adapter.read()).resolves.toEqual(none);
    expect(warn).toHaveBeenCalledWith('user_shell_read_failed: timed out');

    answer = { error: null, stdout: 'not json' };
    await expect(adapter.read()).resolves.toEqual(none);
  });
});
