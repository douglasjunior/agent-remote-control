import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { basename } from 'node:path';


import { IChildProcessRegistryPort } from '../../child-processes/ports/child-process-registry.port.js';
import { IChildSpawnerPort } from '../../child-processes/ports/child-spawner.port.js';
import { PREVIEW_HOST } from '../ports/preview-network.port.js';
import { type IPreviewProcess, type IPreviewProcessPort, type PreviewProcessOptions } from '../ports/preview-process.port.js';
import { errorCodeOf } from '../utils/preview-run.util.js';


/**
 * Runs the command through a shell as the leader of its own process group, so a dev server that starts children
 * (a package manager running a bundler) ends with all of them: `IChildProcessRegistryPort` signals the group and every
 * descendant, on `stop` and when the server shuts down.
 */
@Injectable()
export class ShellPreviewProcessAdapter implements IPreviewProcessPort {
  constructor(
    @Inject(IChildSpawnerPort) private readonly spawner: IChildSpawnerPort,
    @Inject(IChildProcessRegistryPort) private readonly registry: IChildProcessRegistryPort,
  ) {}

  start(options: PreviewProcessOptions): IPreviewProcess {
    const child = this.spawner.spawn(options.command, [], {
      cwd: options.directory,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...options.variables,
        HOST: PREVIEW_HOST,
        ARC_PREVIEW_NAME: previewName(options.folder),
        ...(options.port !== null && { PORT: String(options.port) }),
        ...Object.fromEntries(Object.entries(options.servicePorts ?? {}).map(([name, port]) => [servicePortVariable(name), String(port)])),
        BROWSER: 'none',
        FORCE_COLOR: '0',
        NO_COLOR: '1',
      },
    });
    const outputListeners: ((text: string) => void)[] = [];
    const exitListeners: ((code: number | null) => void)[] = [];

    const collect = (chunk: Buffer) => outputListeners.forEach(listener => listener(chunk.toString('utf8')));
    child.stdout!.on('data', collect);
    child.stderr!.on('data', collect);
    child.on('error', (error) => {
      outputListeners.forEach(listener => listener(`${errorCodeOf(error)}\n`));
    });
    child.on('close', code => exitListeners.forEach(listener => listener(code)));

    return {
      onOutput: listener => void outputListeners.push(listener),
      onExit: listener => void exitListeners.push(listener),
      stop: () => this.registry.terminate(child),
    };
  }
}

/** The variable a service's port travels in: `ARC_PORT_` and its name in upper case, dashes as underscores. */
export function servicePortVariable(name: string): string {
  return `ARC_PORT_${name.toUpperCase().replaceAll('-', '_')}`;
}

/**
 * A name that differs per folder and stays the same between runs, for a tool that keeps state by name (a compose
 * project, a container, a database): `arc-`, the folder's name in lower case letters, digits and dashes, and a hash of
 * its path.
 */
export function previewName(folder: string): string {
  const label = basename(folder).toLowerCase().replaceAll(/[^a-z0-9]+/g, '-').slice(0, 32).replaceAll(/^-+|-+$/g, '');
  const hash = createHash('sha256').update(folder).digest('hex').slice(0, 8);
  return label === '' ? `arc-${hash}` : `arc-${label}-${hash}`;
}
