import { Inject, Injectable } from '@nestjs/common';

import { IProcessRunnerPort } from '../../child-processes/ports/process-runner.port.js';
import type { IProjectRepositoryPort } from '../ports/project-repository.port.js';


const FALLBACK_NAME = 'Agent Remote Control';
const FALLBACK_EMAIL = 'agent-remote-control@localhost.invalid';
const INITIAL_COMMIT_MESSAGE = 'chore: create the project from a template';

@Injectable()
export class GitProjectRepositoryAdapter implements IProjectRepositoryPort {
  constructor(@Inject(IProcessRunnerPort) private readonly processRunner: IProcessRunnerPort) {}

  async initialize(directory: string): Promise<void> {
    await this.git(directory, ['init', '--initial-branch=main']);
    await this.ensureIdentity(directory, 'user.name', FALLBACK_NAME);
    await this.ensureIdentity(directory, 'user.email', FALLBACK_EMAIL);
    await this.git(directory, ['add', '--all']);
    await this.git(directory, ['-c', 'commit.gpgsign=false', 'commit', '--message', INITIAL_COMMIT_MESSAGE]);
  }

  /** Whatever git already has (the user's global identity included) stays; the repository gets its own value only when there is none. */
  private async ensureIdentity(directory: string, key: string, fallback: string): Promise<void> {
    const configured = await this.processRunner.run('git', ['config', key], { cwd: directory });
    if (configured.exitCode !== 0 || configured.output.trim() === '') {
      await this.git(directory, ['config', '--local', key, fallback]);
    }
  }

  private async git(directory: string, args: readonly string[]): Promise<void> {
    const { exitCode, output } = await this.processRunner.run('git', args, { cwd: directory });
    if (exitCode !== 0) {
      throw new Error(`git ${args[0]} failed: ${output.trim() || `exit code ${exitCode}`}`);
    }
  }
}
