import { Injectable, Logger } from '@nestjs/common';
import { spawn } from 'node:child_process';

import type { IUserPathSourcePort } from '../ports/user-path-source.port.js';


/** An interactive shell ignores `SIGTERM`, so a shell still running after this is killed with `SIGKILL`. */
const READ_TIMEOUT_MS = 5_000;

/**
 * Runs the user's login shell (`$SHELL -ilc env`), which reads the same rc files a terminal does, and takes the last
 * `PATH=` line, since rc files may print text of their own. Stdin is closed, because an interactive rc that reads the
 * terminal would wait forever.
 */
@Injectable()
export class LoginShellPathSourceAdapter implements IUserPathSourcePort {
  readonly windows = false;
  private readonly logger = new Logger(LoginShellPathSourceAdapter.name);

  read(): Promise<string | null> {
    const shell = process.env.SHELL?.trim() || '/bin/sh';
    return new Promise((resolve) => {
      let output = '';
      let timedOut = false;
      const child = spawn(shell, ['-ilc', 'env'], { stdio: ['ignore', 'pipe', 'ignore'] });
      const timer = setTimeout(() => {
        timedOut = true;
        child.kill('SIGKILL');
      }, READ_TIMEOUT_MS);
      child.stdout?.setEncoding('utf8');
      child.stdout?.on('data', (chunk: string) => {
        output += chunk;
      });
      child.on('error', (error) => {
        clearTimeout(timer);
        this.logger.warn(`user_path_read_failed: ${error.message}`);
        resolve(null);
      });
      child.on('close', () => {
        clearTimeout(timer);
        if (timedOut) {
          this.logger.warn(`user_path_read_failed: ${shell} took longer than ${READ_TIMEOUT_MS} ms`);
          resolve(null);
          return;
        }
        const line = output.split('\n').findLast(candidate => candidate.startsWith('PATH='));
        resolve(line === undefined ? null : line.slice('PATH='.length).trim());
      });
    });
  }
}
