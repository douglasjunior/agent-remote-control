import { Inject, Injectable } from '@nestjs/common';
import { execFile, type ExecFileException } from 'node:child_process';

import { IChildEnvironmentPort } from '../../child-processes/ports/child-environment.port.js';
import type { IWorkspaceCommandPort, WorkspaceCommandOptions, WorkspaceCommandResult } from '../ports/workspace-command.port.js';


const DEFAULT_TIMEOUT_MS = 120_000;
const MAX_OUTPUT_BYTES = 16 * 1024 * 1024;

@Injectable()
export class NodeWorkspaceCommandAdapter implements IWorkspaceCommandPort {
  constructor(@Inject(IChildEnvironmentPort) private readonly environment: IChildEnvironmentPort) {}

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
      execFile(command, [...args], {
        cwd,
        shell,
        timeout: options?.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        maxBuffer: MAX_OUTPUT_BYTES,
        env: this.environment.build({ cwd, variables: { GIT_TERMINAL_PROMPT: '0' } }),
      }, (error: ExecFileException | null, stdout: string, stderr: string) => {
        const output = `${stdout}${stderr}`;
        if (!error) {
          resolve({ exitCode: 0, output });
        } else if (typeof error.code === 'number') {
          resolve({ exitCode: error.code, output });
        } else {
          resolve({ exitCode: 1, output: `${output}${error.message}` });
        }
      });
    });
  }
}
