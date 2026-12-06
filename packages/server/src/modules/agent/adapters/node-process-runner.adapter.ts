import { Injectable } from '@nestjs/common';
import { spawn as crossSpawn } from 'cross-spawn';
import { spawn as nodeSpawn, type ChildProcess } from 'node:child_process';

import type {
  IProcessRunnerPort,
  ProcessRunResult,
  ProcessSpawnOptions,
} from '../ports/process-runner.port.js';


/**
 * On Windows, npm, pnpm and yarn install a CLI as a `.cmd` shim, and Node.js refuses to spawn one without a shell
 * (CVE-2024-27980). `cross-spawn` runs it through `cmd.exe` with the arguments quoted for it.
 */
@Injectable()
export class NodeProcessRunnerAdapter implements IProcessRunnerPort {
  spawn(
    command: string,
    args: readonly string[],
    options?: ProcessSpawnOptions,
  ): ChildProcess {
    const spawn = process.platform === 'win32' ? crossSpawn : nodeSpawn;
    return spawn(command, [...args], {
      cwd: options?.cwd,
      stdio: options?.stdio,
      env: options?.env,
      signal: options?.signal,
      ...(options?.detached && process.platform !== 'win32' ? { detached: true } : {}),
    });
  }

  run(
    command: string,
    args: readonly string[],
    options?: Pick<ProcessSpawnOptions, 'signal' | 'cwd'>,
  ): Promise<ProcessRunResult> {
    return new Promise((resolve) => {
      const child = this.spawn(command, args, {
        cwd: options?.cwd,
        stdio: ['ignore', 'pipe', 'pipe'],
        signal: options?.signal,
      });

      let output = '';
      const collect = (chunk: Buffer) => {
        output += chunk.toString('utf8');
      };
      child.stdout?.on('data', collect);
      child.stderr?.on('data', collect);

      child.on('error', (error: Error) => {
        resolve({
          exitCode: 1,
          output: output + (error.message || String(error)),
        });
      });
      child.on('close', (code) => {
        resolve({ exitCode: code ?? 1, output });
      });
    });
  }

  runInteractive(command: string, args: readonly string[]): Promise<number> {
    return new Promise((resolve) => {
      const child = this.spawn(command, args, { stdio: 'inherit' });
      child.on('error', () => resolve(1));
      child.on('close', code => resolve(code ?? 0));
    });
  }
}
