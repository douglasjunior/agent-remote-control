import { Inject, Injectable } from '@nestjs/common';
import { execFile } from 'node:child_process';

import { IChildEnvironmentPort } from '../../child-processes/ports/child-environment.port.js';
import { IChildProcessRegistryPort } from '../../child-processes/ports/child-process-registry.port.js';
import type { IProjectRepositoryPort } from '../ports/project-repository.port.js';


const FALLBACK_NAME = 'Agent Remote Control';
const FALLBACK_EMAIL = 'agent-remote-control@localhost.invalid';
const INITIAL_COMMIT_MESSAGE = 'chore: create the project from a template';

@Injectable()
export class GitProjectRepositoryAdapter implements IProjectRepositoryPort {
  constructor(
    @Inject(IChildEnvironmentPort) private readonly environment: IChildEnvironmentPort,
    @Inject(IChildProcessRegistryPort) private readonly registry: IChildProcessRegistryPort,
  ) {}

  async initialize(directory: string): Promise<void> {
    await this.git(directory, ['init', '--initial-branch=main']);
    await this.ensureIdentity(directory, 'user.name', FALLBACK_NAME);
    await this.ensureIdentity(directory, 'user.email', FALLBACK_EMAIL);
    await this.git(directory, ['add', '--all']);
    await this.git(directory, ['-c', 'commit.gpgsign=false', 'commit', '--message', INITIAL_COMMIT_MESSAGE]);
  }

  /** Whatever git already has (the user's global identity included) stays; the repository gets its own value only when there is none. */
  private async ensureIdentity(directory: string, key: string, fallback: string): Promise<void> {
    const configured = await this.git(directory, ['config', key]).catch(() => '');
    if (configured.trim() === '') {
      await this.git(directory, ['config', '--local', key, fallback]);
    }
  }

  private git(directory: string, args: readonly string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = execFile('git', [...args], { cwd: directory, env: this.environment.build({ cwd: directory }) }, (error, stdout, stderr) => {
        if (error) {
          reject(new Error(`git ${args[0]} failed: ${stderr.trim() || error.message}`));
          return;
        }
        resolve(stdout);
      });
      this.registry.register(child);
    });
  }
}
