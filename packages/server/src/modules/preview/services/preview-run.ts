import type { CodedText } from '@agent-remote-control/protocol/message-text';
import type { PreviewMode, PreviewOutputSource, PreviewRunState, PreviewServicePhase, PreviewServiceState } from '@agent-remote-control/protocol/preview';
import { type MessageCode, messageOf } from '@agent-remote-control/protocol/server-message';
import { isDeepStrictEqual } from 'node:util';

import type { PreviewService, ProjectPreview } from '../../projects/models/project-preview.model.js';
import { startOrder, usesOwnPort, withPorts } from '../../projects/utils/project-preview.util.js';
import type { IFileFingerprintPort } from '../../workspace/ports/file-fingerprint.port.js';
import { START_TIMEOUT_MS, STEP_TIMEOUT_MS } from '../constants/preview-limits.constant.js';
import type { IPreviewBundlePort } from '../ports/preview-bundle.port.js';
import type { IPreviewNetworkPort } from '../ports/preview-network.port.js';
import type { IPreviewProcess, IPreviewProcessPort } from '../ports/preview-process.port.js';
import type { IPreviewProxyPort } from '../ports/preview-proxy.port.js';
import { codedError, directoryIn, errorCodeOf, errorText } from '../utils/preview-run.util.js';

import { buildBundle } from './bundle-build.js';
import type { OutputLog, OutputLogEvent } from './output-log.js';
import type { OutputMasker } from './output-masker.js';
import { PreviewSetup, type PreviewSetupDependencies } from './preview-setup.js';
import { runToEnd } from './run-to-end.js';
import { ServiceRun } from './service-run.js';


export const READY_POLL_INTERVAL_MS = 500;

/** The phases of a dev service that run to their end before its process starts. */
type EndingPhase = Extract<PreviewServicePhase, 'cleanup' | 'prepare'>;

const ENDING_PHASE_CODES = {
  cleanup: { timedOut: 'preview.cleanupTimedOut', stopped: 'preview.cleanupStopped', stoppedWithCode: 'preview.cleanupStoppedWithCode' },
  prepare: { timedOut: 'preview.prepareTimedOut', stopped: 'preview.prepareStopped', stoppedWithCode: 'preview.prepareStoppedWithCode' },
} as const satisfies Record<EndingPhase, Record<string, MessageCode>>;

export type PreviewRunDependencies = {
  readonly processes: IPreviewProcessPort;
  readonly fingerprints: IFileFingerprintPort;
  readonly network: IPreviewNetworkPort;
  readonly proxies: IPreviewProxyPort;
  readonly bundles: IPreviewBundlePort;
  /** The address a proxy listens on: where the server listens. */
  readonly proxyHost: string;
  readonly proxySessionTtlMs: () => number;
  /** The variables of a service that have a value: what its processes receive. */
  readonly variables: (service: string) => Readonly<Record<string, string>>;
  /** Hides every stored value of the project in the output of the setup steps and of the services. */
  readonly masker: OutputMasker;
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

/**
 * The preview of one folder in one mode: the setup steps run in order, then the services the opened previews need
 * start, each once its dependencies are ready and its preparation ended, with a process, a port, a log and, for a
 * page, a proxy of its own. A service that fails leaves the others running.
 */
export class PreviewRun {
  private readonly services = new Map<string, ServiceRun>();
  private readonly setup: PreviewSetup;
  private ended = false;
  private dependenciesChanged = false;

  constructor(private readonly options: PreviewRunOptions, private readonly deps: PreviewRunDependencies) {
    this.setup = new PreviewSetup(
      { folder: options.folder, mode: options.mode, steps: options.preview.setup, masker: deps.masker, previousEnded: options.previousEnded },
      {
        processes: deps.processes,
        fingerprints: deps.fingerprints,
        coordinateSetup: deps.coordinateSetup,
        onChange: deps.onChange,
        onOutput: (step, event) => deps.onOutput({ kind: 'setup', step }, event),
        onFailure: deps.onFailure,
      },
    );
  }

  get definition(): ProjectPreview {
    return this.options.preview;
  }

  snapshot(): PreviewRunState {
    return {
      status: 'active',
      setup: this.setup.snapshot(),
      services: [...this.services.values()].map(service => service.state),
      ...(this.dependenciesChanged && { dependenciesChanged: true }),
    };
  }

  /** The output of a setup step or of a phase of a service the run has. */
  output(source: PreviewOutputSource): OutputLog | undefined {
    if (source.kind === 'setup') {
      return this.setup.output(source.step);
    }
    const run = this.services.get(source.service);
    return run?.identity.phases.includes(source.phase) ? run.logs[source.phase] : undefined;
  }

  /**
   * Opens the preview of a web `service`: the setup steps run unless they did, then, in dev, the service and the ones
   * it depends on start (the ones already started stay as they are); a bundled preview builds that service alone. It
   * also tells whether the dependencies changed since the setup was done.
   */
  open(service: string): void {
    this.setup.start();
    this.opened(service);
    void this.checkDependencies();
  }

  /**
   * Starts again what failed in the preview of `service`. A failed setup runs again with every service after it.
   * Manifests or lockfiles changed since the setup was done (a pull or a merge that no install followed, or an install
   * an agent ran) run the setup again while the services that run keep running, since an install that has nothing to
   * do is quick and a bundler takes in what it installs; the services that failed start again after it.
   */
  async retry(service: string): Promise<void> {
    if (this.setup.failed) {
      this.setDependenciesChanged(false);
      this.setup.restart();
      for (const run of this.services.values()) {
        this.launch(run);
      }
      this.opened(service);
      return;
    }
    const setupAgain = await this.setup.restartIfDependenciesChanged();
    if (this.ended) {
      return;
    }
    this.setDependenciesChanged(false);
    if (setupAgain) {
      this.opened(service);
      void this.startFailedAfterSetup();
      return;
    }
    this.setup.start();
    for (const run of this.opened(service)) {
      if (run.state.status === 'failed') {
        this.launch(run);
      }
    }
  }

  /** Once the setup run again ends well, starts again every service that failed, before it or while it ran. */
  private async startFailedAfterSetup(): Promise<void> {
    if (!await this.setup.ready || this.ended) {
      return;
    }
    for (const run of this.services.values()) {
      if (run.state.status === 'failed') {
        this.launch(run);
      }
    }
  }

  /** Whether the manifests or lockfiles differ from what a finished setup read; the panel offers a retry when they do. */
  private async checkDependencies(): Promise<void> {
    const changed = await this.setup.dependenciesChanged();
    if (!this.ended) {
      this.setDependenciesChanged(changed);
    }
  }

  private setDependenciesChanged(changed: boolean): void {
    if (this.dependenciesChanged !== changed) {
      this.dependenciesChanged = changed;
      this.deps.onChange();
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
    void this.buildBundled(run, generation);
  }

  /** The masker took other values: the output kept is masked again and its readers start over. */
  remask(): void {
    this.setup.remask();
    this.services.forEach(run => Object.values(run.logs).forEach(log => log.remask()));
  }

  /**
   * The variables of the services changed: every service whose current start passed other variables than it would now
   * starts again, a bundled one that is running builds again, and a failed one stays failed until a retry. A service that
   * has not started a process yet reads the new variables at its start.
   */
  applyVariables(): void {
    if (this.ended) {
      return;
    }
    for (const run of this.services.values()) {
      const { passedVariables } = run;
      if (passedVariables === undefined || run.state.status === 'failed' || isDeepStrictEqual(passedVariables, this.deps.variables(run.definition.name))) {
        continue;
      }
      if (this.options.mode === 'bundled' && run.state.status === 'running') {
        void this.buildBundled(run, ++run.generation);
      } else {
        this.launch(run);
      }
    }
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
    await Promise.all([this.setup.stop(), ...[...this.services.values()].map(run => run.end())]);
  }

  /** The phases a service goes through in this mode, in order. */
  private phasesOf(definition: PreviewService): PreviewServicePhase[] {
    if (this.options.mode === 'bundled') {
      return ['build'];
    }
    return [
      ...(definition.cleanupCommand === null ? [] : ['cleanup' as const]),
      ...(definition.prepareCommand === null ? [] : ['prepare' as const]),
      'start',
    ];
  }

  /**
   * The runs of the services the preview of `service` needs, each launched as it is first needed. A dev preview's
   * order puts the dependencies of a service before it, so their runs exist when its own is registered.
   */
  private opened(service: string): readonly ServiceRun[] {
    return this.servicesOf(service).map((definition) => {
      const existing = this.services.get(definition.name);
      if (existing !== undefined) {
        return existing;
      }
      const run = this.register(definition);
      this.launch(run);
      return run;
    });
  }

  private servicesOf(service: string): readonly PreviewService[] {
    if (this.options.mode === 'bundled') {
      return this.options.preview.services.filter(definition => definition.name === service);
    }
    return startOrder(this.options.preview, service);
  }

  /**
   * The run of a dependency of `dependent`: the dev start order registers every dependency before the services that
   * need it, so a dependency without a run is a preview `projectPreviewSchema` would have refused.
   */
  private registered(name: string, dependent: string): ServiceRun {
    const run = this.services.get(name);
    if (run === undefined) {
      throw new Error(`Service "${dependent}" depends on "${name}", which the preview does not have`);
    }
    return run;
  }

  private register(definition: PreviewService): ServiceRun {
    const dependencies = this.options.mode === 'bundled'
      ? []
      : definition.dependsOn.map(name => this.registered(name, definition.name));
    const run = new ServiceRun(
      definition,
      this.phasesOf(definition),
      dependencies,
      (phase, event) => this.deps.onOutput({ kind: 'service', service: definition.name, phase }, event),
      this.deps.masker,
    );
    this.services.set(definition.name, run);
    return run;
  }

  /**
   * Starts the service again, from waiting: whatever ran of it before ends, and whoever waited for its earlier start
   * hears that it did not get ready. Its waiting state, with an empty log, and its new `ready` are in place at once, so
   * a dependent launched right after waits for it and nobody reads the failure it had.
   */
  private launch(run: ServiceRun): void {
    const generation = run.restart();
    this.setState(run, { ...run.identity, status: 'waiting' });
    void run.end().then(() => this.start(run, generation));
  }

  private async start(run: ServiceRun, generation: number): Promise<void> {
    if (!await this.setup.ready || this.isStale(run, generation)) {
      return;
    }
    if (this.options.mode === 'bundled') {
      await this.buildBundled(run, generation);
      return;
    }
    if (run.definition.cleanupCommand !== null) {
      if (!await this.runToEndIn(run, generation, 'cleanup', run.definition.cleanupCommand, {})) {
        return;
      }
      if (run.dependencies.length > 0) {
        this.setState(run, { ...run.identity, status: 'waiting' });
      }
    }
    for (const dependency of run.dependencies) {
      const ready = await dependency.ready;
      if (this.isStale(run, generation)) {
        return;
      }
      if (!ready) {
        this.fail(run, 'start', messageOf('preview.dependencyFailed', { dependency: dependency.definition.name }));
        return;
      }
    }
    if (run.definition.prepareCommand !== null && !await this.runToEndIn(run, generation, 'prepare', run.definition.prepareCommand, run.dependencyPorts())) {
      return;
    }
    await this.startProcess(run, generation);
  }

  /** Runs the cleanup or the preparation of the service to its end; `false` when it failed or its start is over. */
  private async runToEndIn(
    run: ServiceRun,
    generation: number,
    phase: EndingPhase,
    command: string,
    servicePorts: Readonly<Record<string, number>>,
  ): Promise<boolean> {
    this.setState(run, { ...run.identity, status: 'starting', phase });
    const code = await runToEnd(this.deps.processes, {
      log: run.logs[phase],
      folder: this.options.folder,
      directory: directoryIn(this.options.folder, run.definition.directory),
      command: withPorts(command, null, servicePorts),
      servicePorts,
      variables: this.passVariables(run),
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
    const codes = ENDING_PHASE_CODES[phase];
    this.fail(run, phase, code === 'timeout'
      ? messageOf(codes.timedOut, { minutes: STEP_TIMEOUT_MS / 60_000 })
      : code === null ? messageOf(codes.stopped) : messageOf(codes.stoppedWithCode, { code }));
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
    const servicePorts = run.dependencyPorts();
    let process: IPreviewProcess;
    try {
      process = this.deps.processes.start({
        folder: this.options.folder,
        directory: directoryIn(this.options.folder, definition.directory),
        command: withPorts(definition.command, port, servicePorts),
        port,
        servicePorts,
        variables: this.passVariables(run),
      });
    } catch (error) {
      this.fail(run, 'start', messageOf('preview.startFailed', { detail: errorCodeOf(error) }));
      return;
    }
    run.process = process;
    run.port = port ?? undefined;
    const log = run.logs.start;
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
        await run.end();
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
      await run.end();
    }
    return false;
  }

  /** A build that ends well makes the service running, with one more revision. */
  private async buildBundled(run: ServiceRun, generation: number): Promise<void> {
    const { buildCommand } = run.definition;
    if (buildCommand === null) {
      this.fail(run, 'build', messageOf('preview.noBuildCommand', { service: run.definition.name }));
      return;
    }
    await buildBundle(run, buildCommand, {
      processes: this.deps.processes,
      bundles: this.deps.bundles,
      folder: this.options.folder,
      variables: this.passVariables(run),
      stopped: () => this.isStale(run, generation),
      building: () => this.setState(run, { ...run.identity, status: 'starting', phase: 'build' }),
      built: (revision) => {
        this.setState(run, { ...run.identity, status: 'running', revision });
        run.settle(true);
        this.deps.onActivity();
      },
      failed: failure => this.fail(run, 'build', failure),
    });
  }

  /** The variables the next process of the service receives, kept as what its current start passed. */
  private passVariables(run: ServiceRun): Readonly<Record<string, string>> {
    run.passedVariables = this.deps.variables(run.definition.name);
    return run.passedVariables;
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
}
