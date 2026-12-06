import { Inject, Injectable } from '@nestjs/common';
import { spawn } from 'node:child_process';

import { IChildEnvironmentPort } from '../../child-processes/ports/child-environment.port.js';
import { IChildProcessRegistryPort } from '../../child-processes/ports/child-process-registry.port.js';
import type { IProjectSetupPort, ProjectSetupResult } from '../ports/project-setup.port.js';


const GROUPS_SUPPORTED = process.platform !== 'win32';
const SETUP_TIMEOUT_MS = 600_000;
const OUTPUT_TAIL_CHARS = 2_000;

@Injectable()
export class ShellProjectSetupAdapter implements IProjectSetupPort {
  constructor(
    @Inject(IChildEnvironmentPort) private readonly environment: IChildEnvironmentPort,
    @Inject(IChildProcessRegistryPort) private readonly registry: IChildProcessRegistryPort,
  ) {}

  run(directory: string, command: string): Promise<ProjectSetupResult> {
    return new Promise((resolve) => {
      const child = spawn(command, {
        cwd: directory,
        shell: true,
        detached: GROUPS_SUPPORTED,
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: SETUP_TIMEOUT_MS,
        env: this.environment.build({ cwd: directory, variables: { CI: 'true' } }),
      });
      this.registry.register(child, { leadsGroup: GROUPS_SUPPORTED });
      let output = '';
      const collect = (chunk: Buffer) => {
        output = (output + chunk.toString('utf8')).slice(-OUTPUT_TAIL_CHARS);
      };
      child.stdout.on('data', collect);
      child.stderr.on('data', collect);
      child.on('error', error => resolve({ ok: false, output: error.message }));
      child.on('close', code => resolve(code === 0 ? { ok: true } : { ok: false, output: output.trim() || `Exited with code ${code}` }));
    });
  }
}
