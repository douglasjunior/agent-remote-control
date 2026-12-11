import { Logger } from '@nestjs/common';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { dataDirectoryAt } from '../testing/fixed-directories.js';

import { LoginShellSourceAdapter } from './login-shell-source.adapter.js';


/** The path of `shell` on this machine, or `null` where it is not installed. */
function installed(shell: string): string | null {
  try {
    return execFileSync('/bin/sh', ['-c', `command -v ${shell}`], { encoding: 'utf8' }).trim() || null;
  } catch {
    return null;
  }
}

/** Startup files that define what a version manager defines, a function and an alias, and print text of their own. */
const STARTUP = [
  'echo "Welcome from the startup file"',
  'export ARC_SPEC_TOOL_HOME="$HOME/.tool"',
  'tool() { echo "tool $*"; }',
  'alias greet=\'echo hello\'',
].join('\n');

describe.each([
  ['bash', ['.bash_profile']],
  ['zsh', ['.zshrc']],
] as const)('LoginShellSourceAdapter with a real %s', (name, files) => {
  const path = installed(name);
  let home: string;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), `arc-shell-${name}-`));
    files.forEach(file => writeFileSync(join(home, file), `${STARTUP}\n`));
    writeFileSync(join(home, name === 'zsh' ? '.zlogout' : '.bash_logout'), 'echo "Bye from the logout file"\n');
    rs.stubEnv('HOME', home);
    rs.stubEnv('ZDOTDIR', home);
    rs.stubEnv('SHELL', path ?? name);
    rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    rs.unstubAllEnvs();
    rs.restoreAllMocks();
    rmSync(home, { recursive: true, force: true });
  });

  it.skipIf(path === null)('should read the exported variables and run a command line with the functions and aliases', async () => {
    const read = await new LoginShellSourceAdapter(dataDirectoryAt(join(home, 'data'))).read();

    expect(read.problem).toBeNull();
    expect(read.variables).toMatchObject({ ARC_SPEC_TOOL_HOME: `${home}/.tool` });
    expect(Object.keys(read.variables ?? {}).filter(variable => variable.startsWith('ARC_SHELL_'))).toEqual([]);
    const { path: shell, snapshot } = read.commandShell!;
    const run = spawnSync(shell, ['-c', '. "$1"; eval "$2"', 'arc', snapshot, 'tool install && greet'], {
      env: { HOME: home, PATH: process.env.PATH },
      encoding: 'utf8',
    });
    expect(run.stdout).toBe('tool install\nhello\n');
  });
});
