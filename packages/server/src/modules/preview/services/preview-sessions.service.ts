import type { PreviewMode, PreviewTask } from '@agent-remote-control/protocol/preview';
import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { join } from 'node:path';

import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import type { PreviewState } from '../models/preview-state.model.js';
import { IPreviewBundlePort } from '../ports/preview-bundle.port.js';
import { IPreviewNetworkPort, PREVIEW_HOST } from '../ports/preview-network.port.js';
import { type IPreviewProcess, IPreviewProcessPort } from '../ports/preview-process.port.js';


export const READY_POLL_INTERVAL_MS = 500;
export const START_TIMEOUT_MS = 60_000;
export const BUILD_TIMEOUT_MS = 600_000;
const LOG_LINES_KEPT = 30;
const LOG_LINES_SHOWN = 20;
const ANSI_SEQUENCE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[ -/]*[@-~]`, 'g');

type Session = {
  readonly folder: string;
  readonly project: string;
  readonly task?: PreviewTask;
  readonly mode: PreviewMode;
  state: PreviewState;
  process?: IPreviewProcess;
  /** Where a running dev server listens. */
  port?: number;
  /** Where the build of a bundled preview writes its files. */
  bundleDirectory?: string;
  logs: string[];
  idleTimer?: ReturnType<typeof setTimeout>;
  buildTimer?: ReturnType<typeof setTimeout>;
  /** Set once the session stopped or failed, so a late exit or poll changes nothing. */
  ended: boolean;
};

export type PreviewStartRequest = {
  readonly folder: string;
  readonly project: string;
  readonly task?: PreviewTask;
  /** The dev command of a dev preview, the build command of a bundled one. */
  readonly command: string;
  readonly mode?: PreviewMode;
  /** The folder a bundled preview serves after the build, relative to `folder`. */
  readonly outputDir?: string;
  /** Builds a running bundled preview again, which is how its files catch up with the changes made since the last build. */
  readonly rebuild?: boolean;
};

/**
 * Previews of a folder, which can be a project folder or a task folder: a dev preview runs the dev server on a free
 * loopback port and tells when it answers; a bundled one runs the build and serves its output. A folder has one of
 * each. A preview stops on request, when nobody has asked about it for the idle timeout, or when the server shuts down.
 */
@Injectable()
export class PreviewSessionsService implements OnModuleDestroy {
  private readonly logger = new Logger(PreviewSessionsService.name);
  private readonly sessions = new Map<string, Session>();
  private readonly listeners = new Set<(state: PreviewState) => void>();

  constructor(
    @Inject(IPreviewProcessPort) private readonly processes: IPreviewProcessPort,
    @Inject(IPreviewNetworkPort) private readonly network: IPreviewNetworkPort,
    @Inject(IPreviewBundlePort) private readonly bundles: IPreviewBundlePort,
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
  ) {}

  async onModuleDestroy(): Promise<void> {
    await Promise.all([...this.sessions.values()].map(session => this.stop(session.folder, '', session.mode)));
  }

  /** `listener` hears every state change of every preview; the returned function removes it. */
  onChange(listener: (state: PreviewState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  state(folder: string, project: string, mode: PreviewMode = 'dev', task?: PreviewTask): PreviewState {
    return this.sessions.get(key(folder, mode))?.state ?? stoppedState(folder, project, mode, task);
  }

  /** Where the dev server of the folder listens, while it runs. */
  devPort(folder: string): number | undefined {
    const session = this.sessions.get(key(folder, 'dev'));
    return session?.state.status === 'running' ? session.port : undefined;
  }

  /** The directory the build of the folder wrote, while its bundled preview runs. */
  bundleDirectory(folder: string): string | undefined {
    const session = this.sessions.get(key(folder, 'bundled'));
    return session?.state.status === 'running' ? session.bundleDirectory : undefined;
  }

  /** Counts as someone still looking: the idle timer starts over. */
  touch(folder: string, mode: PreviewMode = 'dev'): void {
    const session = this.sessions.get(key(folder, mode));
    if (session?.state.status === 'running') {
      this.scheduleIdleStop(session);
    }
  }

  /** Starts the preview unless one already starts or runs for the folder; returns the state right after. */
  async start({ folder, project, task, command, mode = 'dev', outputDir, rebuild = false }: PreviewStartRequest): Promise<PreviewState> {
    const current = this.sessions.get(key(folder, mode));
    if (current?.state.status === 'running' && mode === 'bundled' && rebuild) {
      this.build(current, command);
      return current.state;
    }
    if (current && (current.state.status === 'starting' || current.state.status === 'running')) {
      this.touch(folder, mode);
      return current.state;
    }

    const session: Session = {
      folder,
      project,
      task,
      mode,
      state: { ...stoppedState(folder, project, mode, task), status: 'starting' },
      logs: [],
      ended: false,
    };
    this.sessions.set(key(folder, mode), session);
    this.publish(session, session.state);
    if (mode === 'bundled') {
      session.bundleDirectory = join(folder, outputDir ?? 'dist');
      this.build(session, command);
      return session.state;
    }
    try {
      const port = await this.network.findFreePort();
      if (session.ended) {
        return session.state;
      }
      this.spawn(session, port, command);
    } catch (error) {
      this.fail(session, `The preview could not start: ${error instanceof Error ? error.message : String(error)}`);
    }
    return session.state;
  }

  /** Stops the preview of the folder, if any, and returns the stopped state. */
  async stop(folder: string, project: string, mode: PreviewMode = 'dev', task?: PreviewTask): Promise<PreviewState> {
    const session = this.sessions.get(key(folder, mode));
    if (!session) {
      return stoppedState(folder, project, mode, task);
    }
    session.ended = true;
    clearTimeout(session.idleTimer);
    clearTimeout(session.buildTimer);
    this.sessions.delete(key(folder, mode));
    const stopped = stoppedState(folder, session.project, mode, session.task);
    this.publish(session, stopped);
    await session.process?.stop();
    return stopped;
  }

  private spawn(session: Session, port: number, command: string): void {
    const process = this.processes.start({ directory: session.folder, command: command.replaceAll('{port}', String(port)), port });
    session.process = process;
    session.port = port;
    process.onOutput(text => this.remember(session, text));
    process.onExit((code) => {
      if (!session.ended) {
        const when = session.state.status === 'running' ? '' : ' before the preview was ready';
        this.fail(session, `The dev server stopped${code === null ? '' : ` with exit code ${code}`}${when}`);
      }
    });
    void this.waitUntilReady(session, port);
  }

  /** A build that ends well makes the preview running, with one more revision. */
  private build(session: Session, command: string): void {
    session.logs = [];
    clearTimeout(session.idleTimer);
    this.publish(session, { ...stoppedState(session.folder, session.project, session.mode, session.task), status: 'starting', revision: session.state.revision });
    const process = this.processes.start({ directory: session.folder, command, port: 0 });
    session.process = process;
    process.onOutput(text => this.remember(session, text));
    session.buildTimer = setTimeout(() => {
      if (!session.ended && session.process === process) {
        this.fail(session, `The build did not end within ${BUILD_TIMEOUT_MS / 60_000} minutes`);
        void process.stop();
      }
    }, BUILD_TIMEOUT_MS);
    session.buildTimer.unref();
    process.onExit((code) => {
      clearTimeout(session.buildTimer);
      if (!session.ended && session.process === process) {
        void this.finishBuild(session, code);
      }
    });
  }

  private async finishBuild(session: Session, code: number | null): Promise<void> {
    if (code !== 0) {
      this.fail(session, `The build stopped${code === null ? '' : ` with exit code ${code}`}`);
      return;
    }
    const written = await this.bundles.hasEntry(session.bundleDirectory!);
    if (session.ended) {
      return;
    }
    if (!written) {
      this.fail(session, `The build wrote no index.html in ${session.bundleDirectory}`);
      return;
    }
    this.publish(session, { ...stoppedState(session.folder, session.project, session.mode, session.task), status: 'running', revision: session.state.revision + 1 });
    this.scheduleIdleStop(session);
  }

  private async waitUntilReady(session: Session, port: number): Promise<void> {
    for (let waited = 0; waited < START_TIMEOUT_MS; waited += READY_POLL_INTERVAL_MS) {
      if (session.ended) {
        return;
      }
      if (await this.network.isListening(port)) {
        if (!session.ended) {
          this.publish(session, { ...session.state, status: 'running', url: `http://${PREVIEW_HOST}:${port}` });
          this.scheduleIdleStop(session);
        }
        return;
      }
      await new Promise(resolve => setTimeout(resolve, READY_POLL_INTERVAL_MS));
    }
    if (!session.ended) {
      this.fail(session, `The dev server did not answer on port ${port} within ${START_TIMEOUT_MS / 1_000} seconds`);
      await session.process?.stop();
    }
  }

  private fail(session: Session, error: string): void {
    session.ended = true;
    clearTimeout(session.idleTimer);
    clearTimeout(session.buildTimer);
    this.logger.warn(`[Preview Failed] ${session.project}: ${error}`);
    this.publish(session, {
      ...stoppedState(session.folder, session.project, session.mode, session.task),
      status: 'failed',
      revision: session.state.revision,
      error,
      logs: session.logs.slice(-LOG_LINES_SHOWN),
    });
  }

  private remember(session: Session, text: string): void {
    const lines = text.replace(ANSI_SEQUENCE, '').split(/\r?\n/).map(line => line.trimEnd()).filter(line => line !== '');
    session.logs = [...session.logs, ...lines].slice(-LOG_LINES_KEPT);
  }

  private scheduleIdleStop(session: Session): void {
    clearTimeout(session.idleTimer);
    const idleMs = this.settings.get('PREVIEW_IDLE_TIMEOUT_MS');
    if (idleMs > 0) {
      session.idleTimer = setTimeout(() => {
        this.logger.log(`[Preview Stopped] ${session.project}: idle`);
        void this.stop(session.folder, session.project, session.mode);
      }, idleMs);
      session.idleTimer.unref();
    }
  }

  private publish(session: Session, state: PreviewState): void {
    session.state = state;
    for (const listener of this.listeners) {
      try {
        listener(state);
      } catch (error) {
        this.logger.error(`preview_listener_failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
}

function key(folder: string, mode: PreviewMode): string {
  return `${mode}:${folder}`;
}

function stoppedState(folder: string, project: string, mode: PreviewMode, task?: PreviewTask): PreviewState {
  return { folder, project, ...(task !== undefined && { task }), mode, status: 'stopped', revision: 0 };
}
