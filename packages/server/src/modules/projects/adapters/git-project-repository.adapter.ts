import { Inject, Injectable } from '@nestjs/common';

import { IChildSpawnerPort } from '../../child-processes/ports/child-spawner.port.js';
import type { IProjectRepositoryPort } from '../ports/project-repository.port.js';


const FALLBACK_NAME = 'Agent Remote Control';
const FALLBACK_EMAIL = 'agent-remote-control@localhost.invalid';
const INITIAL_COMMIT_MESSAGE = 'chore: create the project from a template';

@Injectable()
export class GitProjectRepositoryAdapter implements IProjectRepositoryPort {
  constructor(@Inject(IChildSpawnerPort) private readonly spawner: IChildSpawnerPort) {}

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
      const child = this.spawner.spawn('git', args, { cwd: directory, stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      child.stdout?.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });
      child.once('error', (error: Error) => {
        reject(new Error(`git ${args[0]} failed: ${error.message}`));
      });
      child.once('close', (code: number | null) => {
        if (code === 0) {
          resolve(stdout);
        } else {
          reject(new Error(`git ${args[0]} failed: ${stderr.trim() || `exit code ${code}`}`));
        }
      });
    });
  }
}
