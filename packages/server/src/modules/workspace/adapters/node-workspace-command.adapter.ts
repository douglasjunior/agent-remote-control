import { Inject, Injectable } from '@nestjs/common';
import { spawn } from 'node:child_process';

import { IChildEnvironmentPort } from '../../child-processes/ports/child-environment.port.js';
import { IChildProcessRegistryPort } from '../../child-processes/ports/child-process-registry.port.js';
import type { IWorkspaceCommandPort, WorkspaceCommandOptions, WorkspaceCommandResult } from '../ports/workspace-command.port.js';


const GROUPS_SUPPORTED = process.platform !== 'win32';
const DEFAULT_TIMEOUT_MS = 120_000;
const MAX_OUTPUT_CHARS = 16 * 1024 * 1024;

@Injectable()
export class NodeWorkspaceCommandAdapter implements IWorkspaceCommandPort {
  constructor(
    @Inject(IChildEnvironmentPort) private readonly environment: IChildEnvironmentPort,
    @Inject(IChildProcessRegistryPort) private readonly registry: IChildProcessRegistryPort,
  ) {}

  run(cwd: string, command: string, args: readonly string[], options?: WorkspaceCommandOptions): Promise<WorkspaceCommandResult> {
    return this.execute(cwd, command, args, false, options);
  }

  runShell(cwd: string, command: string, options?: WorkspaceCommandOptions): Promise<WorkspaceCommandResult> {
    return this.execute(cwd, command, [], true, options);
  }

  private execute(
    cwd: string,
    command: string,
    args: readonly string[],
    shell: boolean,
    options?: WorkspaceCommandOptions,
  ): Promise<WorkspaceCommandResult> {
    return new Promise((resolve) => {
      const child = spawn(command, [...args], {
        cwd,
        shell,
        detached: GROUPS_SUPPORTED,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: this.environment.build({ cwd, variables: { GIT_TERMINAL_PROMPT: '0' } }),
      });
      this.registry.register(child, { leadsGroup: GROUPS_SUPPORTED });
      const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
      let stdout = '';
      let stderr = '';
      let ended: string | undefined;
      const end = (reason: string) => {
        ended ??= reason;
        void this.registry.terminate(child);
      };
      const timer = setTimeout(() => end(`Timed out after ${timeoutMs} ms`), timeoutMs);
      const collect = (append: (text: string) => void) => (chunk: Buffer) => {
        if (stdout.length + stderr.length <= MAX_OUTPUT_CHARS) {
          append(chunk.toString('utf8'));
          if (stdout.length + stderr.length > MAX_OUTPUT_CHARS) {
            end('The output exceeded the limit');
          }
        }
      };
      child.stdout.on('data', collect((text) => {
        stdout += text;
      }));
      child.stderr.on('data', collect((text) => {
        stderr += text;
      }));
      child.on('error', (error) => {
        clearTimeout(timer);
        resolve({ exitCode: 1, output: `${stdout}${stderr}${error.message}` });
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        const output = `${stdout}${stderr}`;
        resolve(ended === undefined && code !== null ? { exitCode: code, output } : { exitCode: 1, output: `${output}\n${ended ?? 'Ended by a signal'}` });
      });
    });
  }
}
