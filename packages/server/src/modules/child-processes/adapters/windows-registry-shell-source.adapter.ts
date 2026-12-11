import { Injectable, Logger } from '@nestjs/common';
import { execFile } from 'node:child_process';

import type { IUserShellSourcePort, UserShellRead } from '../ports/user-shell-source.port.js';


const READ_TIMEOUT_MS = 5_000;

/**
 * Prints the machine and user environment variables as UTF-8 JSON, unexpanded. `reg query` prints in the console's OEM
 * code page, which corrupts folder names with accents.
 */
const SCRIPT = [
  '$ErrorActionPreference = "Stop"',
  '[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)',
  'function Read-Variables($key) { $item = Get-Item $key; $values = @{}; foreach ($name in $item.GetValueNames()) { $values[$name] = $item.GetValue($name, "", "DoNotExpandEnvironmentNames") }; $values }',
  '@{ machine = Read-Variables "HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment"; user = Read-Variables "HKCU:\\Environment" } | ConvertTo-Json -Compress',
].join('\n');

type Variables = Readonly<Record<string, unknown>>;

/**
 * Reads the machine and the user `Path` from the registry with PowerShell and expands their `%VAR%` references the way
 * Windows builds a new process's environment: user variables over machine ones, over the variables of this process.
 * The machine `Path` comes first, as in a new terminal. Command lines run in `cmd.exe`, which has no functions to load.
 */
@Injectable()
export class WindowsRegistryShellSourceAdapter implements IUserShellSourcePort {
  readonly windows = true;
  private readonly logger = new Logger(WindowsRegistryShellSourceAdapter.name);

  async read(): Promise<UserShellRead> {
    const path = await this.readPath();
    return { variables: path === null ? null : { PATH: path }, commandShell: null, problem: null };
  }

  private readPath(): Promise<string | null> {
    return new Promise((resolve) => {
      const encoded = Buffer.from(SCRIPT, 'utf16le').toString('base64');
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
        { timeout: READ_TIMEOUT_MS, windowsHide: true, encoding: 'utf8' },
        (error, stdout) => {
          if (error) {
            this.logger.warn(`user_shell_read_failed: ${error.message}`);
            resolve(null);
            return;
          }
          resolve(this.parse(stdout));
        },
      );
    });
  }

  private parse(output: string): string | null {
    try {
      const { machine = {}, user = {} } = JSON.parse(output) as { machine?: Variables; user?: Variables };
      const lookup = new Map<string, string>();
      for (const variables of [process.env, machine, user]) {
        for (const [name, value] of Object.entries(variables)) {
          if (typeof value === 'string') {
            lookup.set(name.toUpperCase(), value);
          }
        }
      }
      const expand = (text: string) => text.replace(/%([^%]+)%/g, (reference, name: string) => lookup.get(name.toUpperCase()) ?? reference);
      return [this.path(machine), this.path(user)].filter(Boolean).map(path => expand(expand(path))).join(';');
    } catch (error) {
      this.logger.warn(`user_shell_read_failed: ${(error as Error).message}`);
      return null;
    }
  }

  private path(variables: Variables): string {
    const entry = Object.entries(variables).find(([name]) => name.toUpperCase() === 'PATH');
    return typeof entry?.[1] === 'string' ? entry[1] : '';
  }
}
