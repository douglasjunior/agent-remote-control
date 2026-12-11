import type { CodedText } from '@agent-remote-control/protocol/message-text';
import type { PreviewMode, PreviewOutputSource, PreviewRunState, PreviewServicePhase, PreviewServiceState } from '@agent-remote-control/protocol/preview';
import { type MessageCode, messageOf } from '@agent-remote-control/protocol/server-message';
import { join } from 'node:path';

import type { PreviewService, ProjectPreview } from '../../projects/models/project-preview.model.js';
import { OWN_PORT_TOKEN, startOrder, usesOwnPort } from '../../projects/utils/project-preview.util.js';
import type { IFolderWatchPort } from '../../workspace/ports/folder-watch.port.js';
import { START_TIMEOUT_MS, STEP_TIMEOUT_MS } from '../constants/preview-limits.constant.js';
import type { IPreviewBundlePort } from '../ports/preview-bundle.port.js';
import type { IPreviewNetworkPort } from '../ports/preview-network.port.js';
import type { IPreviewProcess, IPreviewProcessPort } from '../ports/preview-process.port.js';
import type { IPreviewProxy, IPreviewProxyPort } from '../ports/preview-proxy.port.js';
import { codedError, directoryIn, errorText } from '../utils/preview-run.util.js';

import { OutputLog, type OutputLogEvent } from './output-log.js';
import { PreviewSetup, type PreviewSetupDependencies } from './preview-setup.js';
import { runToEnd } from './run-to-end.js';


export const READY_POLL_INTERVAL_MS = 500;
export const DEFAULT_OUTPUT_DIR = 'dist';
export type PreviewRunDependencies = {
  readonly processes: IPreviewProcessPort;
  readonly folderWatch: IFolderWatchPort;
  readonly network: IPreviewNetworkPort;
  readonly proxies: IPreviewProxyPort;
  readonly bundles: IPreviewBundlePort;
  /** The address a proxy listens on: where the server listens. */
  readonly proxyHost: string;
  readonly proxySessionTtlMs: () => number;
  readonly coordinateSetup: PreviewSetupDependencies['coordinateSetup'];
  /** The state changed. */
  readonly onChange: () => void;
  /** The output of a setup step or of a phase of a service changed; a `reset` starts it over with what it holds now. */
  readonly onOutput: (source: PreviewOutputSource, event: OutputLogEvent) => void;
  /** Someone used a page of the preview, or a service became ready: the preview is in use. */
  readonly onActivity: () => void;
  /** A setup step or a service failed. */
  readonly onFailure: (name: string, failure: CodedText<MessageCode>) => void;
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
  /** The fields of its state that say which service it is. */
  readonly identity: ServiceIdentity;
  state: PreviewServiceState;
  /** Bumped on every start, so the callbacks of an earlier start change nothing. */
  generation: number;
  ready: Promise<boolean>;
  settle: (ready: boolean) => void;
  /** The output of each of its phases. */
  readonly logs: ReadonlyMap<PreviewServicePhase, OutputLog>;
  process?: IPreviewProcess;
  port?: number;
  proxy?: IPreviewProxy;
  bundleDirectory?: string;
};

/**
 * The preview of one folder in one mode: the setup steps run once, in order, then the services the opened previews
 * need start, each once its dependencies are ready and its preparation ended, with a process, a port, a log and, for a
 * page, a proxy of its own.
 * A service that fails leaves the others running. A dev preview with setup steps watches the manifests and lockfiles
 * of their folders and, when they change, runs the setup again and restarts its services.
 */
export class PreviewRun {
  private readonly services = new Map<string, ServiceRun>();
  private readonly setup: PreviewSetup;
  private ended = false;
  private restarting = false;
  private restartAgain = false;

  constructor(private readonly options: PreviewRunOptions, private readonly deps: PreviewRunDependencies) {
    this.setup = new PreviewSetup(
      { folder: options.folder, mode: options.mode, steps: options.preview.setup, previousEnded: options.previousEnded },
      {
        processes: deps.processes,
        folderWatch: deps.folderWatch,
        coordinateSetup: deps.coordinateSetup,
        onChange: deps.onChange,
        onOutput: (step, event) => deps.onOutput({ kind: 'setup', step }, event),
        onFailure: deps.onFailure,
        onManifestsWritten: () => void this.onManifestsWritten(),
      },
    );
  }

  get definition(): ProjectPreview {
    return this.options.preview;
  }

  snapshot(): PreviewRunState {
    return { status: 'active', setup: this.setup.snapshot(), services: [...this.services.values()].map(service => service.state) };
  }

  /** The output of a setup step or of a phase of a service the run has. */
  output(source: PreviewOutputSource): OutputLog | undefined {
    return source.kind === 'setup' ? this.setup.output(source.step) : this.services.get(source.service)?.logs.get(source.phase);
  }

  /**
   * Opens the preview of a web `service`: the setup steps run once, then, in dev, the service and the ones it depends
   * on start (the ones already started stay as they are); a bundled preview builds that service alone.
   */
  open(service: string): void {
    this.setup.start();
    for (const definition of this.servicesOf(service)) {
      if (!this.services.has(definition.name)) {
        this.launch(this.register(definition));
      }
    }
  }

  /** Starts again what failed in the preview of `service`: the setup and everything after it, or its failed services. */
  retry(service: string): void {
    if (this.setup.failed) {
      this.setup.restart();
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
    for (const run of this.services.values()) {
      run.settle(false);
    }
    await Promise.all([this.setup.stop(), ...[...this.services.values()].map(run => this.end(run))]);
  }

  /** The phases a service goes through in this mode, in order. */
  private phasesOf(definition: PreviewService): PreviewServicePhase[] {
    if (this.options.mode === 'bundled') {
      return ['build'];
    }
    return definition.prepareCommand === null ? ['start'] : ['prepare', 'start'];
  }

  private servicesOf(service: string): readonly PreviewService[] {
    if (this.options.mode === 'bundled') {
      return this.options.preview.services.filter(definition => definition.name === service);
    }
    return startOrder(this.options.preview, service);
  }

  private register(definition: PreviewService): ServiceRun {
    const identity: ServiceIdentity = { name: definition.name, web: definition.web, dependsOn: [...definition.dependsOn], phases: this.phasesOf(definition) };
    const logs = new Map(identity.phases.map((phase) => {
      const log = new OutputLog();
      log.onEvent(event => this.deps.onOutput({ kind: 'service', service: definition.name, phase }, event));
      return [phase, log] as const;
    }));
    const run: ServiceRun = {
      definition,
      identity,
      state: { ...identity, status: 'waiting' },
      generation: 0,
      ready: Promise.resolve(false),
      settle: () => undefined,
      logs,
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
    run.logs.forEach(log => log.clear());
    this.setState(run, { ...run.identity, status: 'waiting' });
    run.ready = new Promise((resolve) => {
      run.settle = resolve;
    });
    void this.end(run).then(() => this.start(run, generation));
  }

  private async start(run: ServiceRun, generation: number): Promise<void> {
    if (!await this.setup.ready || this.isStale(run, generation)) {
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
    if (run.definition.prepareCommand !== null && !await this.prepare(run, generation, run.definition.prepareCommand)) {
      return;
    }
    await this.startProcess(run, generation);
  }

  /** Runs the service's preparation to its end; `false` when it failed or the start it belongs to is over. */
  private async prepare(run: ServiceRun, generation: number, command: string): Promise<boolean> {
    this.setState(run, { ...run.identity, status: 'starting', phase: 'prepare' });
    const servicePorts = this.dependencyPorts(run.definition);
    const code = await runToEnd(this.deps.processes, {
      log: run.logs.get('prepare')!,
      folder: this.options.folder,
      directory: directoryIn(this.options.folder, run.definition.directory),
      command: withPorts(command, null, servicePorts),
      servicePorts,
      started: (process) => {
        run.process = process;
      },
      stopped: () => this.isStale(run, generation),
    });
    if (this.isStale(run, generation)) {
      return false;
    }
    run.process = undefined;
    if (code === 0) {
      return true;
    }
    this.fail(run, 'prepare', code === 'timeout'
      ? messageOf('preview.prepareTimedOut', { minutes: STEP_TIMEOUT_MS / 60_000 })
      : code === null ? messageOf('preview.prepareStopped') : messageOf('preview.prepareStoppedWithCode', { code }));
    return false;
  }

  private async startProcess(run: ServiceRun, generation: number): Promise<void> {
    const { definition } = run;
    this.setState(run, { ...run.identity, status: 'starting', phase: 'start' });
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
        folder: this.options.folder,
        directory: directoryIn(this.options.folder, definition.directory),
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
    const log = run.logs.get('start')!;
    process.onOutput(text => log.append(text));
    process.onExit((code) => {
      if (this.isStale(run, generation) || run.process !== process) {
        return;
      }
      log.end();
      run.process = undefined;
      const early = run.state.status !== 'running';
      this.fail(run, 'start', code === null
        ? messageOf(early ? 'preview.serviceStoppedEarly' : 'preview.serviceStopped')
        : messageOf(early ? 'preview.serviceStoppedEarlyWithCode' : 'preview.serviceStoppedWithCode', { code }));
    });
    if (port !== null && !await this.waitUntilListening(run, generation, port)) {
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
    const directory = directoryIn(this.options.folder, definition.directory);
    run.bundleDirectory = join(directory, definition.outputDir ?? DEFAULT_OUTPUT_DIR);
    const log = run.logs.get('build')!;
    log.clear();
    this.setState(run, { ...run.identity, status: 'starting', phase: 'build' });
    const code = await runToEnd(this.deps.processes, {
      log,
      folder: this.options.folder,
      directory,
      command: definition.buildCommand!,
      started: (process) => {
        run.process = process;
      },
      stopped: () => this.isStale(run, generation),
    });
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
    this.setState(run, { ...run.identity, status: 'running', revision: revision + 1 });
    run.settle(true);
    this.deps.onActivity();
  }

  private becomeRunning(run: ServiceRun, proxyPort: number | undefined): void {
    this.setState(run, {
      ...run.identity,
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
      ...run.identity,
      status: 'failed',
      phase,
      ...codedError(failure),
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

  /** The manifests or lockfiles changed: the setup runs again and every service of the preview starts again after it. */
  private async onManifestsWritten(): Promise<void> {
    if (this.restarting) {
      this.restartAgain = true;
      return;
    }
    this.restarting = true;
    try {
      do {
        this.restartAgain = false;
        const changed = await this.setup.manifestsChanged();
        if (this.ended || !changed) {
          continue;
        }
        await Promise.all([...this.services.values()].map(run => this.end(run)));
        if (this.ended) {
          return;
        }
        this.setup.restart();
        for (const run of this.services.values()) {
          this.launch(run);
        }
        await this.setup.ready;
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

type ServiceIdentity = Pick<PreviewServiceState, 'name' | 'web' | 'dependsOn' | 'phases'>;
