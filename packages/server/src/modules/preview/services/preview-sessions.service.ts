import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';

import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import type { PreviewState } from '../models/preview-state.model.js';
import { IPreviewNetworkPort, PREVIEW_HOST } from '../ports/preview-network.port.js';
import { type IPreviewProcess, IPreviewProcessPort } from '../ports/preview-process.port.js';


export const READY_POLL_INTERVAL_MS = 500;
export const START_TIMEOUT_MS = 60_000;
const LOG_LINES_KEPT = 30;
const LOG_LINES_SHOWN = 20;
const ANSI_SEQUENCE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[ -/]*[@-~]`, 'g');

type Session = {
  readonly folder: string;
  readonly project: string;
  state: PreviewState;
  process?: IPreviewProcess;
  logs: string[];
  idleTimer?: ReturnType<typeof setTimeout>;
  /** Set once the session stopped or failed, so a late exit or poll changes nothing. */
  ended: boolean;
};

/**
 * One dev server per folder: it starts the process on a free loopback port, tells when the port answers, and stops it
 * on request, when nobody has asked about it for the idle timeout, or when the server shuts down. The folder can be
 * any directory, a project folder or a task folder.
 */
@Injectable()
export class PreviewSessionsService implements OnModuleDestroy {
  private readonly logger = new Logger(PreviewSessionsService.name);
  private readonly sessions = new Map<string, Session>();
  private readonly listeners = new Set<(state: PreviewState) => void>();

  constructor(
    @Inject(IPreviewProcessPort) private readonly processes: IPreviewProcessPort,
    @Inject(IPreviewNetworkPort) private readonly network: IPreviewNetworkPort,
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
  ) {}

  async onModuleDestroy(): Promise<void> {
    await Promise.all([...this.sessions.keys()].map(folder => this.stop(folder, '')));
  }

  /** `listener` hears every state change of every preview; the returned function removes it. */
  onChange(listener: (state: PreviewState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  state(folder: string, project: string): PreviewState {
    return this.sessions.get(folder)?.state ?? { folder, project, status: 'stopped' };
  }

  /** Counts as someone still looking: the idle timer starts over. */
  touch(folder: string): void {
    const session = this.sessions.get(folder);
    if (session?.state.status === 'running') {
      this.scheduleIdleStop(session);
    }
  }

  /** Starts the dev server unless one already starts or runs for the folder; returns the state right after. */
  async start(folder: string, project: string, command: string): Promise<PreviewState> {
    const current = this.sessions.get(folder);
    if (current && (current.state.status === 'starting' || current.state.status === 'running')) {
      this.touch(folder);
      return current.state;
    }

    const session: Session = { folder, project, state: { folder, project, status: 'starting' }, logs: [], ended: false };
    this.sessions.set(folder, session);
    this.publish(session, session.state);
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
  async stop(folder: string, project: string): Promise<PreviewState> {
    const session = this.sessions.get(folder);
    if (!session) {
      return { folder, project, status: 'stopped' };
    }
    session.ended = true;
    clearTimeout(session.idleTimer);
    this.sessions.delete(folder);
    const stopped: PreviewState = { folder, project: session.project, status: 'stopped' };
    this.publish(session, stopped);
    await session.process?.stop();
    return stopped;
  }

  private spawn(session: Session, port: number, command: string): void {
    const process = this.processes.start({ directory: session.folder, command: command.replaceAll('{port}', String(port)), port });
    session.process = process;
    process.onOutput(text => this.remember(session, text));
    process.onExit((code) => {
      if (!session.ended) {
        const when = session.state.status === 'running' ? '' : ' before the preview was ready';
        this.fail(session, `The dev server stopped${code === null ? '' : ` with exit code ${code}`}${when}`);
      }
    });
    void this.waitUntilReady(session, port);
  }

  private async waitUntilReady(session: Session, port: number): Promise<void> {
    for (let waited = 0; waited < START_TIMEOUT_MS; waited += READY_POLL_INTERVAL_MS) {
      if (session.ended) {
        return;
      }
      if (await this.network.isListening(port)) {
        if (!session.ended) {
          this.publish(session, { folder: session.folder, project: session.project, status: 'running', url: `http://${PREVIEW_HOST}:${port}` });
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
    this.logger.warn(`[Preview Failed] ${session.project}: ${error}`);
    this.publish(session, { folder: session.folder, project: session.project, status: 'failed', error, logs: session.logs.slice(-LOG_LINES_SHOWN) });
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
        void this.stop(session.folder, session.project);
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
