import type { PreviewServicePhase, PreviewServiceState } from '@agent-remote-control/protocol/preview';

import type { PreviewService } from '../../projects/models/project-preview.model.js';
import type { IPreviewProcess } from '../ports/preview-process.port.js';
import type { IPreviewProxy } from '../ports/preview-proxy.port.js';

import { OutputLog, type OutputLogEvent } from './output-log.js';
import type { OutputMasker } from './output-masker.js';


/** The fields of a service's state that say which service it is. */
export type ServiceIdentity = Pick<PreviewServiceState, 'name' | 'web' | 'dependsOn' | 'phases'>;

/** One service of a preview run: its state, its start, its output and what it holds while it runs. */
export class ServiceRun {
  readonly identity: ServiceIdentity;
  state: PreviewServiceState;
  /** Bumped on every start, so the callbacks of an earlier start change nothing. */
  generation = 0;
  ready: Promise<boolean> = Promise.resolve(false);
  /** The output of each phase; only the phases it goes through in its mode write to theirs. */
  readonly logs: Readonly<Record<PreviewServicePhase, OutputLog>>;
  process?: IPreviewProcess;
  port?: number;
  proxy?: IPreviewProxy;
  bundleDirectory?: string;
  /** The variables the current start passed to its processes, once it started one; a new start clears it. */
  passedVariables?: Readonly<Record<string, string>>;
  private settleReady: (ready: boolean) => void = () => undefined;

  /**
   * `dependencies` are the runs of the services it waits for before it starts: the ones `definition.dependsOn` names in
   * a dev preview, none in a bundled one, which builds the service alone.
   */
  constructor(
    readonly definition: PreviewService,
    phases: PreviewServicePhase[],
    readonly dependencies: readonly ServiceRun[],
    onOutput: (phase: PreviewServicePhase, event: OutputLogEvent) => void,
    masker: OutputMasker,
  ) {
    this.identity = { name: definition.name, web: definition.web, dependsOn: [...definition.dependsOn], phases };
    this.state = { ...this.identity, status: 'waiting' };
    const logOf = (phase: PreviewServicePhase) => {
      const log = new OutputLog(masker);
      log.onEvent(event => onOutput(phase, event));
      return log;
    };
    this.logs = { cleanup: logOf('cleanup'), prepare: logOf('prepare'), start: logOf('start'), build: logOf('build') };
  }

  /** Tells whoever waits for the service whether it got ready; only the first answer of a start counts. */
  settle(ready: boolean): void {
    this.settleReady(ready);
  }

  /**
   * Begins a new start: whoever waited for the earlier one hears that the service did not get ready, the logs are
   * emptied and `ready` is a new promise. Answers the generation of the new start.
   */
  restart(): number {
    const generation = ++this.generation;
    this.passedVariables = undefined;
    this.settle(false);
    Object.values(this.logs).forEach(log => log.clear());
    this.ready = new Promise((resolve) => {
      this.settleReady = resolve;
    });
    return generation;
  }

  /** Ends the process and the proxy of the service. */
  async end(): Promise<void> {
    const { process, proxy } = this;
    this.process = undefined;
    this.proxy = undefined;
    await Promise.all([process?.stop(), proxy?.close()]);
  }

  /** The ports of the dependencies that listen on a port of their own. */
  dependencyPorts(): Record<string, number> {
    const ports: Record<string, number> = {};
    for (const dependency of this.dependencies) {
      if (dependency.port !== undefined) {
        ports[dependency.definition.name] = dependency.port;
      }
    }
    return ports;
  }
}
