import type { DesktopUpdateAction } from '@agent-remote-control/protocol/desktop-api';

import { ITimers } from '../server/server-supervisor.js';

import { AppUpdateEvent, IAppUpdatePort } from './app-update.port.js';


export type UpdateState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'downloading'; version: string }
  | { kind: 'ready'; version: string; action: DesktopUpdateAction }
  /** The restart into `version` is under way, so nothing offers it again. */
  | { kind: 'installing'; version: string };

export type AppUpdateWorkflowOptions = {
  port: IAppUpdatePort;
  timers: ITimers;
  log: (text: string) => void;
  /** The turns the server runs now, which the restart ends. */
  runningTurns: () => number;
  /** Asks the person to restart now although `runningTurns` turns are running; true when they agree. */
  confirmRestart: (version: string, runningTurns: number) => Promise<boolean>;
  /** Stops what must not outlive the app (the server) and lets a new instance start while this one quits. */
  prepareInstall: () => Promise<void>;
  /** The installation failed after `prepareInstall`: the app opens again. */
  recoverFromFailedInstall: () => void;
  /** Gives the person the installer to download by hand. */
  openReleasePage: () => void;
  /** True for the app run from outside the Applications folder on macOS. */
  mustMoveToApplications: () => boolean;
  moveToApplications: () => void;
  checkIntervalMs?: number;
};

/** electron-builder writes app-update.yml next to dmg, zip, NSIS and AppImage builds only. */
const NO_UPDATE_CONFIG = /ENOENT.*app-update\.yml/;

const DEFAULT_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

type Listener = (state: UpdateState) => void;

/**
 * Looks for updates at launch, every few hours and when the computer wakes, and downloads a newer version by itself; a
 * Microsoft Store package's version is `ready` once found, since the Store installs it. Installing needs the person's
 * choice: the workflow only reports that a version is `ready`, and `install()` runs when the person asks for it, after
 * they confirm the restart when it would end turns in progress.
 */
export class AppUpdateWorkflow {
  private current: UpdateState = { kind: 'idle' };
  private readonly listeners = new Set<Listener>();
  /** The updater reports a failed check twice, as an event and as a rejection; one line is enough. */
  private warnedInCheck = false;
  /** One install at a time: a click while the confirmation is open or the restart is under way does nothing more. */
  private installing = false;

  constructor(private readonly options: AppUpdateWorkflowOptions) {}

  get state(): UpdateState {
    return this.current;
  }

  subscribe(listener: Listener): void {
    this.listeners.add(listener);
  }

  /** Checks now and again every interval. An installation that gets no update does nothing. */
  start(): void {
    if (this.options.port.delivery === 'none') {
      return;
    }
    this.options.port.onEvent(event => this.handle(event));
    void this.check().finally(() => this.schedule());
  }

  /** A check outside the schedule, such as the one when the computer resumes from sleep. */
  async check(): Promise<void> {
    if (this.options.port.delivery === 'none' || this.current.kind !== 'idle') {
      return;
    }
    this.set({ kind: 'checking' });
    this.warnedInCheck = false;
    this.options.log('Checking for updates');
    try {
      await this.options.port.check();
    } catch (error) {
      this.reportFailure('Update check failed', messageOf(error));
    }
    // No `available` event means there is nothing newer.
    if (this.state.kind === 'checking') {
      if (!this.warnedInCheck) {
        this.options.log('No update available');
      }
      this.set({ kind: 'idle' });
    }
  }

  /** The person chose the offer: restart into the new version, move the app to Applications, or open the Store. */
  async install(): Promise<void> {
    const state = this.current;
    if (state.kind !== 'ready') {
      return;
    }
    if (state.action === 'move') {
      this.options.moveToApplications();
      return;
    }
    if (state.action === 'store') {
      await this.openStore();
      return;
    }
    if (this.installing) {
      return;
    }
    this.installing = true;
    try {
      if (await this.restartConfirmed(state.version)) {
        await this.restartIntoUpdate(state.version);
      }
    } finally {
      this.installing = false;
    }
  }

  /** Only a restart that ends running turns asks the person first. */
  private async restartConfirmed(version: string): Promise<boolean> {
    const runningTurns = this.options.runningTurns();
    return runningTurns === 0 || this.options.confirmRestart(version, runningTurns);
  }

  private async restartIntoUpdate(version: string): Promise<void> {
    try {
      this.options.log(`Restarting to install update ${version}`);
      this.set({ kind: 'installing', version });
      await this.options.prepareInstall();
      await this.options.port.install();
    } catch (error) {
      this.options.log(`Update install failed: ${messageOf(error)}`);
      this.options.recoverFromFailedInstall();
      this.options.openReleasePage();
    }
  }

  /** Nothing restarts, so nothing asks first. */
  private async openStore(): Promise<void> {
    try {
      await this.options.port.install();
    } catch (error) {
      this.options.log(`Opening the Microsoft Store failed: ${messageOf(error)}`);
    }
  }

  private handle(event: AppUpdateEvent): void {
    if (event.kind === 'available') {
      this.found(event.version);
    } else if (event.kind === 'downloaded') {
      this.options.log(`Update ${event.version} downloaded`);
      this.set({ kind: 'ready', version: event.version, action: this.options.mustMoveToApplications() ? 'move' : 'restart' });
    } else {
      this.reportFailure('Update error', event.message);
    }
  }

  private found(version: string): void {
    if (this.options.port.delivery === 'store') {
      this.options.log(`Update ${version} available in the Microsoft Store`);
      this.set({ kind: 'ready', version, action: 'store' });
      return;
    }
    this.options.log(`Update ${version} found, downloading`);
    this.set({ kind: 'downloading', version });
    void this.options.port.download().catch((error) => {
      this.options.log(`Update download failed: ${messageOf(error)}`);
      this.set({ kind: 'idle' });
    });
  }

  private reportFailure(prefix: string, message: string): void {
    this.warnOnce(NO_UPDATE_CONFIG.test(message)
      ? 'Updates are off: this build has no app-update.yml (a development or unpacked build).'
      : `${prefix}: ${shortMessage(message)}`);
  }

  private warnOnce(text: string): void {
    if (!this.warnedInCheck) {
      this.warnedInCheck = true;
      this.options.log(text);
    }
  }

  private schedule(): void {
    this.options.timers.set(() => {
      void this.check().finally(() => this.schedule());
    }, this.options.checkIntervalMs ?? DEFAULT_CHECK_INTERVAL_MS);
  }

  private set(state: UpdateState): void {
    this.current = state;
    for (const listener of this.listeners) {
      listener(state);
    }
  }
}

/** The first line of a message, and for a release feed that answered 404 (no release published yet) a plain sentence. */
function shortMessage(message: string): string {
  const feed = /(latest[\w-]*\.yml)/.exec(message)?.[1];
  if (feed && message.includes('404')) {
    return `no release feed yet (${feed} answered 404)`;
  }
  return message.split('\n')[0];
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
