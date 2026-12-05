import { Injectable } from '@nestjs/common';
import { spawn } from 'node:child_process';

import { withoutHostSecrets } from '../../agent/utils/agent-env.util.js';
import type { IProjectSetupPort, ProjectSetupResult } from '../ports/project-setup.port.js';


const SETUP_TIMEOUT_MS = 600_000;
const OUTPUT_TAIL_CHARS = 2_000;

@Injectable()
export class ShellProjectSetupAdapter implements IProjectSetupPort {
  run(directory: string, command: string): Promise<ProjectSetupResult> {
    return new Promise((resolve) => {
      const child = spawn(command, {
        cwd: directory,
        shell: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: SETUP_TIMEOUT_MS,
        env: { ...withoutHostSecrets(), CI: 'true' },
      });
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
