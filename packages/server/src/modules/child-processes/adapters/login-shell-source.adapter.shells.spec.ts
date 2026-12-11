import { Logger } from '@nestjs/common';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { dataDirectoryAt } from '../../paths/testing/fixed-directories.js';
import { StubChildProcessRegistry } from '../testing/stub-child-process-registry.js';
import { commandShellArgs } from '../utils/command-shell.util.js';

import { LoginShellSourceAdapter } from './login-shell-source.adapter.js';


/** The path of `shell` on this machine, or `null` where it is not installed. */
function installed(shell: string): string | null {
  try {
    return execFileSync('/bin/sh', ['-c', `command -v ${shell}`], { encoding: 'utf8' }).trim() || null;
  } catch {
    return null;
  }
}

/** What both startup files do: print text, export a variable, define a function and an alias, and see what the server passes. */
const COMMON = [
  'echo "Welcome from the startup file"',
  'export ARC_SPEC_TOOL_HOME="$HOME/.tool"',
  'export ARC_SPEC_SAW_SECRET="${DISCORD_BOT_TOKEN:-none}"',
  'tool() { echo "tool $*"; }',
  'alias greet=\'echo hello\'',
];

/** zsh adds what a plugin framework defines: an autoloaded function, a global alias, a trap and a hook. */
const ZSHRC = [
  ...COMMON,
  'fpath=("$HOME/functions" $fpath)',
  'autoload -Uz lazy missing',
  'alias -g G=\'| grep\'',
  'TRAPEXIT() { echo "trap fired"; }',
  'precmd() { echo "hook fired"; }',
];

const BASH_PROFILE = [...COMMON, 'set -o noclobber'];

describe.each([
  ['bash', '.bash_profile', BASH_PROFILE, 'tool install && greet; echo "args=$#"', 'tool install\nhello\nargs=0\n'],
  ['zsh', '.zshrc', ZSHRC, 'tool install && greet; echo "args=$#"; lazy; echo a G b', 'tool install\nhello\nargs=0\nlazy loaded\na G b\n'],
] as const)('LoginShellSourceAdapter with a real %s', (name, file, startup, line, expected) => {
  const path = installed(name);
  let home: string;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), `arc-shell-${name}-`));
    writeFileSync(join(home, file), `${startup.join('\n')}\n`);
    writeFileSync(join(home, name === 'zsh' ? '.zlogout' : '.bash_logout'), 'echo "Bye from the logout file"\n');
    mkdirSync(join(home, 'functions'));
    writeFileSync(join(home, 'functions', 'lazy'), 'echo "lazy loaded"\n');
    mkdirSync(join(home, 'data', 'shell'), { recursive: true });
    writeFileSync(join(home, 'data', 'shell', `snapshot.${name}.tmp`), 'left by an earlier read\n');
    rs.stubEnv('HOME', home);
    rs.stubEnv('ZDOTDIR', home);
    rs.stubEnv('SHELL', path ?? name);
    rs.stubEnv('DISCORD_BOT_TOKEN', 'server-secret');
    rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    rs.unstubAllEnvs();
    rs.restoreAllMocks();
    rmSync(home, { recursive: true, force: true });
  });

  it.skipIf(path === null)('should read the variables, keep the server\'s from the startup files, and run a command line as in a terminal', async () => {
    const read = await new LoginShellSourceAdapter(dataDirectoryAt(join(home, 'data')), new StubChildProcessRegistry()).read();

    expect(read.problem).toBeNull();
    expect(read.variables).toMatchObject({ ARC_SPEC_TOOL_HOME: `${home}/.tool`, ARC_SPEC_SAW_SECRET: 'none' });
    expect(Object.keys(read.variables ?? {}).filter(variable => variable.startsWith('ARC_SHELL_'))).toEqual([]);
    const commandShell = read.commandShell!;
    expect(statSync(join(home, 'data', 'shell')).mode & 0o777).toBe(0o700);
    expect(statSync(commandShell.snapshot).mode & 0o777).toBe(0o600);
    const run = spawnSync(commandShell.path, commandShellArgs(commandShell, line), {
      env: { HOME: home, PATH: process.env.PATH },
      encoding: 'utf8',
    });
    expect(run.stdout).toBe(expected);
    expect(run.stderr).toBe('');
  });
});
