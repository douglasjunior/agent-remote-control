import type { CodedText } from '@agent-remote-control/protocol/message-text';
import type { PreviewMode, PreviewRunState, PreviewServicePhase, PreviewServiceState } from '@agent-remote-control/protocol/preview';
import { type MessageCode, messageOf } from '@agent-remote-control/protocol/server-message';
import { join } from 'node:path';

import type { PreviewService, PreviewSetupStep, ProjectPreview } from '../../projects/models/project-preview.model.js';
import { OWN_PORT_TOKEN, startOrder, usesOwnPort } from '../../projects/utils/project-preview.util.js';
import type { IFolderWatchPort } from '../../workspace/ports/folder-watch.port.js';
import type { IPreviewBundlePort } from '../ports/preview-bundle.port.js';
import type { IPreviewNetworkPort } from '../ports/preview-network.port.js';
import type { IPreviewProcess, IPreviewProcessPort } from '../ports/preview-process.port.js';
import type { IPreviewProxy, IPreviewProxyPort } from '../ports/preview-proxy.port.js';

import { OutputTail } from './output-tail.js';


export const READY_POLL_INTERVAL_MS = 500;
export const START_TIMEOUT_MS = 60_000;
/** How long a setup step or a build may run. */
export const STEP_TIMEOUT_MS = 600_000;
export const DEFAULT_OUTPUT_DIR = 'dist';
/**
 * How many times the setup runs again because the manifests or lockfiles changed while it ran; past it, a setup that
 * keeps rewriting them (stamping a version, say) counts as done with what it wrote last.
 */
export const SETUP_RERUNS_FOR_CHANGES = 2;
export const DEPENDENCY_MANIFEST_FILES = ['package.json', 'pnpm-lock.yaml', 'package-lock.json', 'yarn.lock', 'bun.lock', 'bun.lockb'] as const;

export type SetupFailure = {
  readonly step: string;
  readonly failure: CodedText<MessageCode>;
  readonly logs: readonly string[];
  readonly logsCut: boolean;
};

/** How the setup steps of a folder ended: done, failed at a step, or cut short because the preview stopped. */
export type SetupOutcome = { readonly kind: 'done' } | { readonly kind: 'failed'; readonly failure: SetupFailure } | { readonly kind: 'stopped' };

export type PreviewRunDependencies = {
  readonly processes: IPreviewProcessPort;
  readonly network: IPreviewNetworkPort;
  readonly proxies: IPreviewProxyPort;
  readonly bundles: IPreviewBundlePort;
  readonly folderWatch: IFolderWatchPort;
  /** The address a proxy listens on: where the server listens. */
  readonly proxyHost: string;
  readonly proxySessionTtlMs: () => number;
  /**
   * Runs `setup` unless the setup of the folder already runs for another preview, whose outcome it then shares;
   * `onStep` hears each step that starts, whichever preview runs it.
   */
  readonly coordinateSetup: (
    folder: string,
    onStep: (step: string) => void,
    setup: (report: (step: string) => void) => Promise<SetupOutcome>,
  ) => Promise<SetupOutcome>;
  /** The state changed. */
  readonly onChange: () => void;
  /** Someone used a page of the preview, or a service became ready: the preview is in use. */
  readonly onActivity: () => void;
  readonly onFailure: (service: string, failure: CodedText<MessageCode>) => void;
};

export type PreviewRunOptions = {
  readonly folder: string;
  readonly mode: PreviewMode;
  readonly preview: ProjectPreview;
  /** The ports the services had last, tried first; a project folder's dev preview passes them, a task folder none. */
  readonly preferredPorts?: ReadonlyMap<string, number>;
  /** Called when a service is given a port other than its preferred one, to keep it for the next start. */
  readonly onPortAllocated?: (service: string, port: number) => void;
  /**
   * The end of the run this one replaces in the folder and mode, if it is still ending: nothing starts before it, so
   * its processes have let go of the ports this run's services take.
   */
  readonly previousEnded?: Promise<void>;
};

type ServiceRun = {
  readonly definition: PreviewService;
  state: PreviewServiceState;
  /** Bumped on every start, so the callbacks of an earlier start change nothing. */
  generation: number;
  ready: Promise<boolean>;
  settle: (ready: boolean) => void;
  readonly tail: OutputTail;
  process?: IPreviewProcess;
  port?: number;
  proxy?: IPreviewProxy;
  bundleDirectory?: string;
};

type SetupPhase =
  | { readonly kind: 'running'; readonly step: string }
  | { readonly kind: 'failed'; readonly failure: SetupFailure }
  | { readonly kind: 'done' };

/**
 * The preview of one folder in one mode: the setup steps run once, in order, then the services the opened previews
 * need start, each once its dependencies are ready, with a process, a port, a log and, for a page, a proxy of its own.
 * A service that fails leaves the others running. A dev preview with setup steps watches the manifests and lockfiles
 * of their folders and, when they change, runs the setup again and restarts its services.
 */
export class PreviewRun {
  private readonly services = new Map<string, ServiceRun>();
  private setup: SetupPhase = { kind: 'done' };
  private setupDone: Promise<boolean> = Promise.resolve(true);
  private setupStarted = false;
  private readonly setupTail = new OutputTail();
  private setupProcess?: IPreviewProcess;
  private ended = false;
  private dependencyFingerprint?: string;
  private stopWatching?: () => void;
  private restarting = false;
  private restartAgain = false;

  constructor(private readonly options: PreviewRunOptions, private readonly deps: PreviewRunDependencies) {}

  get definition(): ProjectPreview {
    return this.options.preview;
  }

  snapshot(): PreviewRunState {
    const services = [...this.services.values()].map(service => service.state);
    switch (this.setup.kind) {
      case 'running':
        return { status: 'starting', step: this.setup.step, services };
      case 'failed': {
        const { step, failure, logs, logsCut } = this.setup.failure;
        return { status: 'failed', step, ...codedError(failure), logs: [...logs], logsCut, services };
      }
      case 'done':
        return { status: 'running', services };
    }
  }

  /**
   * Opens the preview of a web `service`: the setup steps run once, then, in dev, the service and the ones it depends
   * on start (the ones already started stay as they are); a bundled preview builds that service alone.
   */
  open(service: string): void {
    this.startSetup();
    for (const definition of this.servicesOf(service)) {
      if (!this.services.has(definition.name)) {
        this.launch(this.register(definition));
      }
    }
  }

  /** Starts again what failed in the preview of `service`: the setup and everything after it, or its failed services. */
  retry(service: string): void {
    if (this.setup.kind === 'failed') {
      this.setupStarted = false;
      this.startSetup();
      for (const run of this.services.values()) {
        this.launch(run);
      }
      this.open(service);
      return;
    }
    this.open(service);
    for (const definition of this.servicesOf(service)) {
      const run = this.services.get(definition.name)!;
      if (run.state.status === 'failed') {
        this.launch(run);
      }
    }
  }

  /** Builds a bundled service again, which is how its page catches up with the changes made since its last build. */
  rebuild(service: string): void {
    const run = this.services.get(service);
    if (run === undefined || run.state.status !== 'running') {
      this.open(service);
      return;
    }
    const generation = ++run.generation;
    void this.build(run, generation);
  }

  /** Where a running web service listens: a page is all a browser may reach. */
  servicePort(service: string): number | undefined {
    const run = this.services.get(service);
    return run?.state.status === 'running' && run.definition.web ? run.port : undefined;
  }

  /** The directory a running bundled service is served from. */
  bundleDirectory(service: string): string | undefined {
    const run = this.services.get(service);
    return run?.state.status === 'running' ? run.bundleDirectory : undefined;
  }

  /** A single-use ticket for the proxy of a running web service. */
  issueTicket(service: string, host: string): { readonly proxyPort: number; readonly ticket: string } | undefined {
    const run = this.services.get(service);
    if (run?.state.status !== 'running' || run.proxy === undefined) {
      return undefined;
    }
    return { proxyPort: run.proxy.port, ticket: run.proxy.issueTicket(host) };
  }

  /** Ends every process and proxy of the preview and resolves once they are gone. */
  async stop(): Promise<void> {
    this.ended = true;
    this.stopWatching?.();
    this.stopWatching = undefined;
    const setup = this.setupProcess;
    this.setupProcess = undefined;
    for (const run of this.services.values()) {
      run.settle(false);
    }
    await Promise.all([setup?.stop(), ...[...this.services.values()].map(run => this.end(run))]);
  }

  private servicesOf(service: string): readonly PreviewService[] {
    if (this.options.mode === 'bundled') {
      return this.options.preview.services.filter(definition => definition.name === service);
    }
    return startOrder(this.options.preview, service);
  }

  private register(definition: PreviewService): ServiceRun {
    const run: ServiceRun = {
      definition,
      state: { ...identityOf(definition), status: 'waiting' },
      generation: 0,
      ready: Promise.resolve(false),
      settle: () => undefined,
      tail: new OutputTail(),
    };
    this.services.set(definition.name, run);
    return run;
  }

  /**
   * Starts the service again, from waiting: whatever ran of it before ends, and whoever waited for its earlier start
   * hears that it did not get ready. Its waiting state, with an empty log, and its new `ready` are in place at once, so
   * a dependent launched right after waits for it and nobody reads the failure it had.
   */
  private launch(run: ServiceRun): void {
    const generation = ++run.generation;
    run.settle(false);
    run.tail.clear();
    this.setState(run, { ...identityOf(run.definition), status: 'waiting' });
    run.ready = new Promise((resolve) => {
      run.settle = resolve;
    });
    void this.end(run).then(() => this.start(run, generation));
  }

  private async start(run: ServiceRun, generation: number): Promise<void> {
    if (!await this.setupDone || this.isStale(run, generation)) {
      return;
    }
    if (this.options.mode === 'bundled') {
      await this.build(run, generation);
      return;
    }
    for (const dependency of run.definition.dependsOn) {
      const ready = await this.services.get(dependency)!.ready;
      if (this.isStale(run, generation)) {
        return;
      }
      if (!ready) {
        this.fail(run, 'start', messageOf('preview.dependencyFailed', { dependency }));
        return;
      }
    }
    await this.startProcess(run, generation);
  }

  private async startProcess(run: ServiceRun, generation: number): Promise<void> {
    const { definition } = run;
    this.setState(run, { ...identityOf(definition), status: 'starting', phase: 'start' });
    let port: number | null = null;
    try {
      if (usesOwnPort(definition.command)) {
        port = await this.allocatePort(run);
      }
    } catch (error) {
      this.fail(run, 'start', messageOf('preview.startFailed', { detail: errorText(error) }));
      return;
    }
    if (this.isStale(run, generation)) {
      return;
    }
    const servicePorts = this.dependencyPorts(definition);
    let process: IPreviewProcess;
    try {
      process = this.deps.processes.start({
        directory: this.directoryOf(definition.directory),
        command: withPorts(definition.command, port, servicePorts),
        port,
        servicePorts,
      });
    } catch (error) {
      this.fail(run, 'start', messageOf('preview.startFailed', { detail: errorText(error) }));
      return;
    }
    run.process = process;
    run.port = port ?? undefined;
    process.onOutput(text => run.tail.append(text));
    process.onExit((code) => {
      if (this.isStale(run, generation) || run.process !== process) {
        return;
      }
      run.process = undefined;
      const early = run.state.status !== 'running';
      this.fail(run, 'start', code === null
        ? messageOf(early ? 'preview.serviceStoppedEarly' : 'preview.serviceStopped')
        : messageOf(early ? 'preview.serviceStoppedEarlyWithCode' : 'preview.serviceStoppedWithCode', { code }));
    });
    const readyPort = port ?? definition.readyPort;
    if (readyPort !== null && !await this.waitUntilListening(run, generation, readyPort)) {
      return;
    }
    if (this.isStale(run, generation)) {
      return;
    }
    if (!definition.web || port === null) {
      this.becomeRunning(run, undefined);
      return;
    }
    try {
      const proxy = await this.deps.proxies.start({
        targetPort: port,
        host: this.deps.proxyHost,
        preferredPort: this.options.preferredPorts !== undefined && port < 65_535 ? port + 1 : undefined,
        sessionTtlMs: this.deps.proxySessionTtlMs(),
        onActivity: this.deps.onActivity,
      });
      if (this.isStale(run, generation)) {
        await proxy.close();
        return;
      }
      run.proxy = proxy;
      this.becomeRunning(run, proxy.port);
    } catch (error) {
      if (!this.isStale(run, generation)) {
        this.fail(run, 'start', messageOf('preview.proxyFailed', { detail: errorText(error) }));
        await this.end(run);
      }
    }
  }

  private async waitUntilListening(run: ServiceRun, generation: number, port: number): Promise<boolean> {
    for (let waited = 0; waited < START_TIMEOUT_MS; waited += READY_POLL_INTERVAL_MS) {
      if (this.isStale(run, generation) || run.state.status === 'failed') {
        return false;
      }
      if (await this.deps.network.isListening(port)) {
        return true;
      }
      await new Promise(resolve => setTimeout(resolve, READY_POLL_INTERVAL_MS));
    }
    if (!this.isStale(run, generation) && run.state.status !== 'failed') {
      this.fail(run, 'start', messageOf('preview.serviceSilent', { port, seconds: START_TIMEOUT_MS / 1_000 }));
      await this.end(run);
    }
    return false;
  }

  /** A build that ends well makes the service running, with one more revision. */
  private async build(run: ServiceRun, generation: number): Promise<void> {
    const { definition } = run;
    const revision = run.state.status === 'running' ? run.state.revision : 0;
    const directory = this.directoryOf(definition.directory);
    run.bundleDirectory = join(directory, definition.outputDir ?? DEFAULT_OUTPUT_DIR);
    run.tail.clear();
    this.setState(run, { ...identityOf(definition), status: 'starting', phase: 'build' });
    const code = await this.runToEnd(run.tail, directory, definition.buildCommand!, (process) => {
      run.process = process;
    }, () => this.isStale(run, generation));
    if (this.isStale(run, generation)) {
      return;
    }
    run.process = undefined;
    if (code === 'timeout') {
      this.fail(run, 'build', messageOf('preview.buildTimedOut', { minutes: STEP_TIMEOUT_MS / 60_000 }));
      return;
    }
    if (code !== 0) {
      this.fail(run, 'build', code === null ? messageOf('preview.buildStopped') : messageOf('preview.buildStoppedWithCode', { code }));
      return;
    }
    const written = await this.deps.bundles.hasEntry(run.bundleDirectory);
    if (this.isStale(run, generation)) {
      return;
    }
    if (!written) {
      this.fail(run, 'build', messageOf('preview.buildWroteNoIndex', { directory: run.bundleDirectory }));
      return;
    }
    this.setState(run, { ...identityOf(definition), status: 'running', revision: revision + 1 });
    run.settle(true);
    this.deps.onActivity();
  }

  private becomeRunning(run: ServiceRun, proxyPort: number | undefined): void {
    this.setState(run, {
      ...identityOf(run.definition),
      status: 'running',
      ...(proxyPort !== undefined && { proxyPort }),
      revision: 0,
    });
    run.settle(true);
    this.deps.onActivity();
  }

  private fail(run: ServiceRun, phase: PreviewServicePhase, failure: CodedText<MessageCode>): void {
    this.deps.onFailure(run.definition.name, failure);
    this.setState(run, {
      ...identityOf(run.definition),
      status: 'failed',
      phase,
      ...codedError(failure),
      logs: [...run.tail.lines],
      logsCut: run.tail.isCut,
    });
    run.settle(false);
    const proxy = run.proxy;
    run.proxy = undefined;
    void proxy?.close();
  }

  /** Ends the process and the proxy of a service. */
  private async end(run: ServiceRun): Promise<void> {
    const { process, proxy } = run;
    run.process = undefined;
    run.proxy = undefined;
    await Promise.all([process?.stop(), proxy?.close()]);
  }

  private isStale(run: ServiceRun, generation: number): boolean {
    return this.ended || run.generation !== generation;
  }

  private setState(run: ServiceRun, state: PreviewServiceState): void {
    run.state = state;
    this.deps.onChange();
  }

  /**
   * A service that starts again tries the port it had first, since the services that depend on it were given that
   * port; a first start tries the port the service had last, when the folder keeps them.
   */
  private async allocatePort(run: ServiceRun): Promise<number> {
    const { name } = run.definition;
    const preferred = run.port ?? this.options.preferredPorts?.get(name);
    const port = await this.deps.network.findFreePort(preferred);
    if (port !== preferred) {
      this.options.onPortAllocated?.(name, port);
    }
    return port;
  }

  /** The ports of the services `definition` depends on that listen on a port of their own. */
  private dependencyPorts(definition: PreviewService): Record<string, number> {
    const ports: Record<string, number> = {};
    for (const dependency of definition.dependsOn) {
      const port = this.services.get(dependency)?.port;
      if (port !== undefined) {
        ports[dependency] = port;
      }
    }
    return ports;
  }

  private directoryOf(directory: string | null): string {
    return directory === null ? this.options.folder : join(this.options.folder, directory);
  }

  private startSetup(): void {
    if (this.setupStarted) {
      return;
    }
    this.setupStarted = true;
    const previousEnded = this.options.previousEnded ?? Promise.resolve();
    if (this.options.preview.setup.length === 0) {
      this.setup = { kind: 'done' };
      this.setupDone = previousEnded.then(() => !this.ended);
      return;
    }
    this.setup = { kind: 'running', step: this.options.preview.setup[0].name };
    this.setupDone = previousEnded.then(() => this.runSetup());
  }

  private async runSetup(): Promise<boolean> {
    const watching = this.options.mode === 'dev';
    let reruns = 0;
    for (;;) {
      const before = watching ? await this.fingerprint() : undefined;
      if (this.ended) {
        return false;
      }
      const outcome = await this.deps.coordinateSetup(this.options.folder, step => this.showStep(step), report => this.runSteps(report));
      if (this.ended) {
        return false;
      }
      if (outcome.kind === 'failed') {
        this.setup = { kind: 'failed', failure: outcome.failure };
        this.deps.onFailure(outcome.failure.step, outcome.failure.failure);
        this.deps.onChange();
        return false;
      }
      if (outcome.kind === 'stopped') {
        continue;
      }
      const after = watching ? await this.fingerprint() : undefined;
      if (this.ended) {
        return false;
      }
      if (before !== after && reruns < SETUP_RERUNS_FOR_CHANGES) {
        reruns += 1;
        continue;
      }
      this.dependencyFingerprint = after;
      if (watching) {
        this.watchDependencies();
      }
      this.setup = { kind: 'done' };
      this.deps.onChange();
      return true;
    }
  }

  private showStep(step: string): void {
    if (!this.ended) {
      this.setup = { kind: 'running', step };
      this.deps.onChange();
    }
  }

  private async runSteps(report: (step: string) => void): Promise<SetupOutcome> {
    for (const step of this.options.preview.setup) {
      this.setupTail.clear();
      report(step.name);
      const outcome = await this.runStep(step);
      if (outcome.kind !== 'done') {
        return outcome;
      }
    }
    return { kind: 'done' };
  }

  private async runStep(step: PreviewSetupStep): Promise<SetupOutcome> {
    const code = await this.runToEnd(this.setupTail, this.directoryOf(step.directory), step.command, (process) => {
      this.setupProcess = process;
    }, () => this.ended);
    this.setupProcess = undefined;
    if (this.ended) {
      return { kind: 'stopped' };
    }
    if (code === 0) {
      return { kind: 'done' };
    }
    const failure = code === 'timeout'
      ? messageOf('preview.setupTimedOut', { step: step.name, minutes: STEP_TIMEOUT_MS / 60_000 })
      : code === null
        ? messageOf('preview.setupStopped', { step: step.name })
        : messageOf('preview.setupStoppedWithCode', { step: step.name, code });
    return { kind: 'failed', failure: { step: step.name, failure, logs: [...this.setupTail.lines], logsCut: this.setupTail.isCut } };
  }

  /**
   * Runs a command that takes no port until it ends or `STEP_TIMEOUT_MS` passes, keeping its output in `tail`; it ends
   * the process on a timeout and when `stopped` turns true while it waits.
   */
  private runToEnd(
    tail: OutputTail,
    directory: string,
    command: string,
    started: (process: IPreviewProcess) => void,
    stopped: () => boolean,
  ): Promise<number | null | 'timeout'> {
    return new Promise((resolve) => {
      let process: IPreviewProcess;
      try {
        process = this.deps.processes.start({ directory, command, port: null });
      } catch (error) {
        tail.append(errorText(error));
        resolve(null);
        return;
      }
      started(process);
      process.onOutput(text => tail.append(text));
      const timer = setTimeout(() => {
        void process.stop();
        resolve('timeout');
      }, STEP_TIMEOUT_MS);
      timer.unref();
      process.onExit((code) => {
        clearTimeout(timer);
        resolve(stopped() ? null : code);
      });
    });
  }

  private watchedFolders(): readonly string[] {
    return [...new Set([this.options.folder, ...this.options.preview.setup.map(step => this.directoryOf(step.directory))])];
  }

  private async fingerprint(): Promise<string> {
    const parts = await Promise.all(this.watchedFolders().map(folder => this.deps.folderWatch.fingerprint(folder, DEPENDENCY_MANIFEST_FILES)));
    return parts.join(':');
  }

  private watchDependencies(): void {
    if (this.stopWatching !== undefined) {
      return;
    }
    const unsubscribes = this.watchedFolders().map(folder =>
      this.deps.folderWatch.watch(folder, DEPENDENCY_MANIFEST_FILES, () => void this.onDependencyChange()));
    this.stopWatching = () => unsubscribes.forEach(unsubscribe => unsubscribe());
  }

  /** The manifests or lockfiles changed: the setup runs again and every service of the preview starts again after it. */
  private async onDependencyChange(): Promise<void> {
    if (this.restarting) {
      this.restartAgain = true;
      return;
    }
    this.restarting = true;
    try {
      do {
        this.restartAgain = false;
        const next = await this.fingerprint();
        if (this.ended || next === this.dependencyFingerprint) {
          continue;
        }
        await Promise.all([...this.services.values()].map(run => this.end(run)));
        if (this.ended) {
          return;
        }
        this.setupStarted = false;
        this.startSetup();
        for (const run of this.services.values()) {
          this.launch(run);
        }
        await this.setupDone;
      } while (!this.ended && this.restartAgain);
    } finally {
      this.restarting = false;
      this.restartAgain = false;
    }
  }
}

/** The command with `{port}` and every `{port:<name>}` of a dependency replaced by the port. */
export function withPorts(command: string, port: number | null, servicePorts: Readonly<Record<string, number>>): string {
  const own = port === null ? command : command.replaceAll(OWN_PORT_TOKEN, String(port));
  return own.replace(/\{port:([^}]*)\}/g, (token, name: string) => (name in servicePorts ? String(servicePorts[name]) : token));
}

/** The fields of a service's state that say which service it is. */
function identityOf(definition: PreviewService): Pick<PreviewServiceState, 'name' | 'web' | 'dependsOn'> {
  return { name: definition.name, web: definition.web, dependsOn: [...definition.dependsOn] };
}

function codedError(failure: CodedText<MessageCode>): { readonly error: string; readonly code: MessageCode; readonly params?: CodedText<MessageCode>['params'] } {
  return { error: failure.text, code: failure.code, ...(failure.params && { params: failure.params }) };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
