import type { CodedText } from '@agent-remote-control/protocol/message-text';
import type { PreviewMode, PreviewOutputSource, PreviewRunState, PreviewServiceState } from '@agent-remote-control/protocol/preview';
import type { MessageCode } from '@agent-remote-control/protocol/server-message';

import type { PreviewSetupStep, ProjectPreview } from '../../projects/models/project-preview.model.js';
import { previewService } from '../../projects/testing/project-preview.fixture.js';
import { StubFileFingerprintPort } from '../../workspace/testing/stub-file-fingerprint.port.js';
import { START_TIMEOUT_MS, STEP_TIMEOUT_MS } from '../constants/preview-limits.constant.js';
import type { IPreviewProxy } from '../ports/preview-proxy.port.js';
import { StubPreviewBundlePort, StubPreviewNetworkPort, StubPreviewProcessPort } from '../testing/stub-preview-ports.js';
import { StubPreviewProxyPort } from '../testing/stub-preview-proxy.js';

import type { OutputLogEvent } from './output-log.js';
import { OutputMasker } from './output-masker.js';
import { PreviewRun, type PreviewRunDependencies, READY_POLL_INTERVAL_MS } from './preview-run.js';
import { SETUP_RERUNS_FOR_CHANGES, type SetupOutcome } from './preview-setup.js';


const FOLDER = '/workspaces/shop';

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

const DB = previewService({ name: 'db', command: 'docker compose run --rm --no-deps -p 127.0.0.1:{port}:5432 db' });
const API = previewService({ name: 'api', directory: 'apps/api', command: 'pnpm dev --port {port}', dependsOn: ['db'] });
const STORE = previewService({ name: 'store', directory: 'apps/store', command: 'vite --port {port} --api {port:api}', web: true, dependsOn: ['api'], buildCommand: 'pnpm build', outputDir: 'out' });
const ADMIN = previewService({ name: 'admin', directory: 'apps/admin', command: 'vite --port {port}', web: true, dependsOn: ['api'], buildCommand: 'pnpm build' });
const INSTALL: PreviewSetupStep = { name: 'install', command: 'pnpm install', directory: null };
const GENERATE: PreviewSetupStep = { name: 'generate', command: 'pnpm prisma generate', directory: 'apps/api' };
const MONOREPO: ProjectPreview = { setup: [], services: [DB, API, STORE, ADMIN] };

/** Lets every promise chain started by the run settle, as many turns as the longest chain takes. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) {
    await rs.advanceTimersByTimeAsync(0);
  }
}

function stateOf(run: PreviewRun, name: string): PreviewServiceState {
  const snapshot = run.snapshot();
  if (snapshot.status === 'stopped') {
    throw new Error('A run is never stopped');
  }
  return snapshot.services.find(candidate => candidate.name === name)!;
}

describe('PreviewRun', () => {
  let processes: StubPreviewProcessPort;
  let network: StubPreviewNetworkPort;
  let proxies: StubPreviewProxyPort;
  let bundles: StubPreviewBundlePort;
  let fingerprints: StubFileFingerprintPort;
  let changes: number;
  let snapshots: PreviewRunState[];
  let activity: number;
  let failures: { readonly service: string; readonly failure: CodedText<MessageCode> }[];
  let allocated: [string, number][];
  let variables: Record<string, Record<string, string>>;
  let masker: OutputMasker;
  let outputs: { readonly source: PreviewOutputSource; readonly event: OutputLogEvent }[];

  beforeEach(() => {
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    processes = new StubPreviewProcessPort();
    network = new StubPreviewNetworkPort();
    proxies = new StubPreviewProxyPort();
    bundles = new StubPreviewBundlePort();
    fingerprints = new StubFileFingerprintPort();
    changes = 0;
    snapshots = [];
    activity = 0;
    failures = [];
    allocated = [];
    outputs = [];
    variables = {};
    masker = new OutputMasker();
  });

  afterEach(() => {
    rs.useRealTimers();
    rs.restoreAllMocks();
  });

  function createRun({ preview = MONOREPO, mode = 'dev', preferredPorts, coordinateSetup }: {
    readonly preview?: ProjectPreview;
    readonly mode?: PreviewMode;
    readonly preferredPorts?: ReadonlyMap<string, number>;
    readonly coordinateSetup?: PreviewRunDependencies['coordinateSetup'];
  } = {}): PreviewRun {
    const run: PreviewRun = new PreviewRun(
      { folder: FOLDER, mode, preview, ...(preferredPorts !== undefined && { preferredPorts, onPortAllocated: (name, port) => allocated.push([name, port]) }) },
      {
        processes,
        network,
        proxies,
        bundles,
        fingerprints,
        proxyHost: '127.0.0.1',
        proxySessionTtlMs: () => 1_000,
        variables: service => variables[service] ?? {},
        masker,
        coordinateSetup: coordinateSetup ?? ((_folder, progress, setup) => ({ progress, outcome: setup(progress) })),
        onOutput: (source, event) => outputs.push({ source, event }),
        onChange: () => {
          changes += 1;
          snapshots.push(run.snapshot());
        },
        onActivity: () => {
          activity += 1;
        },
        onFailure: (name, failure) => failures.push({ service: name, failure }),
      },
    );
    return run;
  }

  function processOf(command: string) {
    return processes.started.filter(process => process.options.command === command).at(-1)!;
  }

  function listenAll(): void {
    [5200, 5201, 5202, 5203].forEach(port => network.listening.add(port));
  }

  describe('dev', () => {
    it('should refuse to open a service whose dependency the preview does not have', () => {
      const run = createRun({ preview: { setup: [], services: [previewService({ name: 'web', command: 'vite --port {port}', web: true, dependsOn: ['ghost'] })] } });

      expect(() => run.open('web')).toThrow('Service "web" depends on "ghost", which the preview does not have');
    });

    it('should start a web service after the services it depends on, each in its folder, with the ports it names', async () => {
      listenAll();
      const run = createRun();

      run.open('store');
      await settle();

      expect(processes.started.map(process => process.options)).toEqual([
        { folder: FOLDER, directory: FOLDER, command: 'docker compose run --rm --no-deps -p 127.0.0.1:5200:5432 db', port: 5200, servicePorts: {}, variables: {} },
        { folder: FOLDER, directory: `${FOLDER}/apps/api`, command: 'pnpm dev --port 5201', port: 5201, servicePorts: { db: 5200 }, variables: {} },
        { folder: FOLDER, directory: `${FOLDER}/apps/store`, command: 'vite --port 5202 --api 5201', port: 5202, servicePorts: { api: 5201 }, variables: {} },
      ]);
      expect(run.snapshot()).toEqual({
        status: 'active',
        setup: [],
        services: [
          { name: 'db', web: false, dependsOn: [], phases: ['start'], status: 'running', revision: 0 },
          { name: 'api', web: false, dependsOn: ['db'], phases: ['start'], status: 'running', revision: 0 },
          { name: 'store', web: true, dependsOn: ['api'], phases: ['start'], status: 'running', proxyPort: 6200, revision: 0 },
        ],
      });
      expect(proxies.started.map(proxy => proxy.options)).toEqual([{ targetPort: 5202, host: '127.0.0.1', preferredPort: undefined, sessionTtlMs: 1_000, onActivity: expect.any(Function) }]);
      expect(run.definition).toBe(MONOREPO);
      expect(activity).toBe(3);
      expect(changes).toBeGreaterThan(0);
    });

    it('should prepare a service once its dependencies are ready and start it after, with a log for each phase', async () => {
      listenAll();
      const api = previewService({ ...API, prepareCommand: 'pnpm migrate' });
      const store = previewService({ ...STORE, prepareCommand: 'pnpm seed --api {port:api}' });
      const run = createRun({ preview: { setup: [], services: [DB, api, store] } });

      run.open('store');
      await settle();
      expect(stateOf(run, 'api')).toEqual({ name: 'api', web: false, dependsOn: ['db'], phases: ['prepare', 'start'], status: 'starting', phase: 'prepare' });
      expect(processOf('pnpm migrate').options).toEqual({ folder: FOLDER, directory: `${FOLDER}/apps/api`, command: 'pnpm migrate', port: null, servicePorts: { db: 5200 }, variables: {} });
      expect(processes.started.map(process => process.options.command)).not.toContain('pnpm dev --port 5201');

      processOf('pnpm migrate').print('migrated\n');
      processOf('pnpm migrate').exit(0);
      await settle();
      expect(processOf('pnpm seed --api 5201').options).toEqual({ folder: FOLDER, directory: `${FOLDER}/apps/store`, command: 'pnpm seed --api 5201', port: null, servicePorts: { api: 5201 }, variables: {} });
      processOf('pnpm seed --api 5201').exit(0);
      await settle();

      expect(run.snapshot()).toMatchObject({ status: 'active', services: [{ name: 'db', status: 'running' }, { name: 'api', status: 'running' }, { name: 'store', status: 'running' }] });
      processOf('pnpm dev --port 5201').print('listening\n');
      processOf('pnpm dev --port 5201').exit(1);
      await settle();
      expect(stateOf(run, 'api')).toMatchObject({ status: 'failed', phase: 'start' });
      expect(run.output({ kind: 'service', service: 'api', phase: 'prepare' })?.snapshot().lines).toEqual(['migrated']);
      expect(run.output({ kind: 'service', service: 'api', phase: 'start' })?.snapshot().lines).toEqual(['listening']);
      expect(run.output({ kind: 'service', service: 'nobody', phase: 'start' })).toBeUndefined();
    });

    it.each([
      [3, 'The service\'s preparation stopped with exit code 3', 'preview.prepareStoppedWithCode'],
      [null, 'The service\'s preparation stopped', 'preview.prepareStopped'],
    ])('should fail a service whose preparation ends with %s, and never start it', async (code, error, messageCode) => {
      listenAll();
      const run = createRun({ preview: { setup: [], services: [previewService({ name: 'api', command: 'pnpm dev --port {port}', prepareCommand: 'pnpm migrate' })] } });

      run.open('api');
      await settle();
      processOf('pnpm migrate').print('no database\n');
      processOf('pnpm migrate').exit(code);
      await settle();

      expect(stateOf(run, 'api')).toEqual({ name: 'api', web: false, dependsOn: [], phases: ['prepare', 'start'], status: 'failed', phase: 'prepare', error, code: messageCode, ...(code !== null && { params: { code } }) });
      expect(run.output({ kind: 'service', service: 'api', phase: 'prepare' })?.snapshot()).toEqual({ lines: ['no database'], cut: false });
      expect(processes.started).toHaveLength(1);
      expect(failures).toEqual([{ service: 'api', failure: expect.objectContaining({ code: messageCode }) }]);
    });

    it('should end a preparation that runs too long, and one the preview stopped', async () => {
      const preview = { setup: [], services: [previewService({ name: 'api', command: 'pnpm dev --port {port}', prepareCommand: 'pnpm migrate' })] };
      const slow = createRun({ preview });
      slow.open('api');
      await settle();
      await rs.advanceTimersByTimeAsync(STEP_TIMEOUT_MS);
      await settle();
      expect(stateOf(slow, 'api')).toMatchObject({ status: 'failed', phase: 'prepare', code: 'preview.prepareTimedOut', error: 'The service\'s preparation did not end within 10 minutes' });
      expect(processOf('pnpm migrate').stopped).toBe(true);

      const stopped = createRun({ preview });
      stopped.open('api');
      await settle();
      const preparation = processes.started.at(-1)!;
      await stopped.stop();
      preparation.exit(null);
      await settle();
      expect(preparation.stopped).toBe(true);
      expect(processes.started.at(-1)).toBe(preparation);
    });

    it('should clean up a service on every start, before awaiting what it needs, with no port and a log of its own', async () => {
      const api = previewService({ ...API, cleanupCommand: 'docker rm -f shop-api', prepareCommand: 'pnpm migrate' });
      const run = createRun({ preview: { setup: [], services: [DB, api] } });

      run.open('api');
      await settle();
      expect(stateOf(run, 'db')).toMatchObject({ status: 'starting', phase: 'start' });
      expect(stateOf(run, 'api')).toEqual({ name: 'api', web: false, dependsOn: ['db'], phases: ['cleanup', 'prepare', 'start'], status: 'starting', phase: 'cleanup' });
      expect(processOf('docker rm -f shop-api').options).toEqual({ folder: FOLDER, directory: `${FOLDER}/apps/api`, command: 'docker rm -f shop-api', port: null, servicePorts: {}, variables: {} });

      processOf('docker rm -f shop-api').print('removed\n');
      processOf('docker rm -f shop-api').exit(0);
      await settle();
      expect(stateOf(run, 'api')).toMatchObject({ status: 'waiting' });
      expect(processes.started.map(process => process.options.command)).not.toContain('pnpm migrate');

      listenAll();
      await rs.advanceTimersByTimeAsync(READY_POLL_INTERVAL_MS);
      await settle();
      processOf('pnpm migrate').exit(0);
      await settle();
      expect(stateOf(run, 'api')).toMatchObject({ status: 'running' });
      expect(run.output({ kind: 'service', service: 'api', phase: 'cleanup' })?.snapshot().lines).toEqual(['removed']);

      processOf('pnpm dev --port 5201').exit(1);
      await settle();
      await run.retry('api');
      await settle();
      expect(processes.started.filter(process => process.options.command === 'docker rm -f shop-api')).toHaveLength(2);
      expect(stateOf(run, 'api')).toMatchObject({ status: 'starting', phase: 'cleanup' });
    });

    it.each([
      [3, 'The service\'s cleanup stopped with exit code 3', 'preview.cleanupStoppedWithCode'],
      [null, 'The service\'s cleanup stopped', 'preview.cleanupStopped'],
    ])('should fail a service whose cleanup ends with %s, and never prepare or start it', async (code, error, messageCode) => {
      listenAll();
      const run = createRun({ preview: { setup: [], services: [previewService({ name: 'db', command: 'db --port {port}', cleanupCommand: 'docker rm -f shop-db', prepareCommand: 'db-init' })] } });

      run.open('db');
      await settle();
      processOf('docker rm -f shop-db').exit(code);
      await settle();

      expect(stateOf(run, 'db')).toEqual({ name: 'db', web: false, dependsOn: [], phases: ['cleanup', 'prepare', 'start'], status: 'failed', phase: 'cleanup', error, code: messageCode, ...(code !== null && { params: { code } }) });
      expect(processes.started).toHaveLength(1);
    });

    it('should go from its cleanup straight on when it needs no other service', async () => {
      listenAll();
      const run = createRun({ preview: { setup: [], services: [previewService({ name: 'db', command: 'db --port {port}', cleanupCommand: 'docker rm -f shop-db' })] } });

      run.open('db');
      await settle();
      processOf('docker rm -f shop-db').exit(0);
      await settle();

      const states = snapshots.flatMap(state => (state.status === 'active' ? state.services.map(service => service.status) : []));
      expect(states).toContain('running');
      expect(states.slice(states.indexOf('starting'))).not.toContain('waiting');
    });

    it('should end a cleanup that runs too long', async () => {
      const run = createRun({ preview: { setup: [], services: [previewService({ name: 'db', command: 'db --port {port}', cleanupCommand: 'docker rm -f shop-db' })] } });
      run.open('db');
      await settle();
      await rs.advanceTimersByTimeAsync(STEP_TIMEOUT_MS);
      await settle();

      expect(stateOf(run, 'db')).toMatchObject({ status: 'failed', phase: 'cleanup', code: 'preview.cleanupTimedOut', error: 'The service\'s cleanup did not end within 10 minutes' });
      expect(processOf('docker rm -f shop-db').stopped).toBe(true);
    });

    it('should run a backend two previews share once, and serve only the pages', async () => {
      listenAll();
      const run = createRun();

      run.open('store');
      await settle();
      run.open('admin');
      await settle();

      expect(processes.started.map(process => process.options.command)).toEqual([
        'docker compose run --rm --no-deps -p 127.0.0.1:5200:5432 db',
        'pnpm dev --port 5201',
        'vite --port 5202 --api 5201',
        'vite --port 5203',
      ]);
      expect(run.servicePort('admin')).toBe(5203);
      expect(run.servicePort('api')).toBeUndefined();
      expect(run.servicePort('db')).toBeUndefined();
    });

    it('should keep a service waiting until its dependency listens on its port', async () => {
      const run = createRun();

      run.open('store');
      await settle();

      expect(processes.started).toHaveLength(1);
      expect(stateOf(run, 'db')).toEqual({ name: 'db', web: false, dependsOn: [], phases: ['start'], status: 'starting', phase: 'start' });
      expect(stateOf(run, 'api')).toEqual({ name: 'api', web: false, dependsOn: ['db'], phases: ['start'], status: 'waiting' });

      listenAll();
      await rs.advanceTimersByTimeAsync(READY_POLL_INTERVAL_MS);
      await settle();

      expect(stateOf(run, 'store').status).toBe('running');
    });

    it('should count a service without a port of its own as ready once it started', async () => {
      const worker = previewService({ name: 'worker', command: 'pnpm worker' });
      const run = createRun({ preview: { setup: [], services: [worker, { ...ADMIN, dependsOn: ['worker'] }] } });

      run.open('admin');
      await settle();

      expect(stateOf(run, 'worker')).toEqual({ name: 'worker', web: false, dependsOn: [], phases: ['start'], status: 'running', revision: 0 });
      expect(processes.started.map(process => process.options.command)).toEqual(['pnpm worker', 'vite --port 5200']);
    });

    it('should fail what depends on a service that stopped before it was ready, with that service named', async () => {
      const run = createRun();
      run.open('store');
      await settle();
      processOf('docker compose run --rm --no-deps -p 127.0.0.1:5200:5432 db').print('Error: port 5432 is taken\n');

      processOf('docker compose run --rm --no-deps -p 127.0.0.1:5200:5432 db').exit(1);
      await settle();

      expect(stateOf(run, 'db')).toEqual({
        name: 'db',
        web: false,
        dependsOn: [],
        phases: ['start'],
        status: 'failed',
        phase: 'start',
        error: 'The service stopped with exit code 1 before it was ready',
        code: 'preview.serviceStoppedEarlyWithCode',
        params: { code: 1 },
      });
      expect(run.output({ kind: 'service', service: 'db', phase: 'start' })?.snapshot().lines).toEqual(['Error: port 5432 is taken']);
      expect(stateOf(run, 'api')).toMatchObject({ status: 'failed', error: 'The "db" service it needs did not start', code: 'preview.dependencyFailed', params: { dependency: 'db' } });
      expect(stateOf(run, 'store')).toMatchObject({ status: 'failed', error: 'The "api" service it needs did not start' });
      expect(failures.map(failure => failure.service)).toEqual(['db', 'api', 'store']);
    });

    it('should keep the other services running when one stops', async () => {
      listenAll();
      const run = createRun();
      run.open('store');
      run.open('admin');
      await settle();

      processOf('vite --port 5202 --api 5201').exit(null);
      await settle();

      expect(stateOf(run, 'store')).toMatchObject({ status: 'failed', error: 'The service stopped', code: 'preview.serviceStopped' });
      expect(proxies.started[0].closed).toBe(true);
      expect(stateOf(run, 'admin').status).toBe('running');
      expect(stateOf(run, 'api').status).toBe('running');
      expect(run.issueTicket('store', 'localhost')).toBeUndefined();
    });

    it('should say the exit code of a service that stopped after it was ready', async () => {
      listenAll();
      const run = createRun();
      run.open('store');
      await settle();

      processOf('pnpm dev --port 5201').exit(3);

      expect(stateOf(run, 'api')).toMatchObject({ status: 'failed', error: 'The service stopped with exit code 3', code: 'preview.serviceStoppedWithCode' });
    });

    it('should say a service stopped before it was ready without a code', async () => {
      const run = createRun({ preview: { setup: [], services: [{ ...ADMIN, dependsOn: [] }] } });
      run.open('admin');
      await settle();

      processOf('vite --port 5200').exit(null);

      expect(stateOf(run, 'admin')).toMatchObject({ status: 'failed', error: 'The service stopped before it was ready', code: 'preview.serviceStoppedEarly' });
    });

    it('should start again the failed services a preview needs on a retry', async () => {
      const run = createRun();
      run.open('store');
      await settle();
      processOf('docker compose run --rm --no-deps -p 127.0.0.1:5200:5432 db').exit(1);
      await settle();
      listenAll();

      await run.retry('store');
      await settle();

      expect(processes.started.map(process => process.options.command)).toEqual([
        'docker compose run --rm --no-deps -p 127.0.0.1:5200:5432 db',
        'docker compose run --rm --no-deps -p 127.0.0.1:5200:5432 db',
        'pnpm dev --port 5201',
        'vite --port 5202 --api 5201',
      ]);
      expect(stateOf(run, 'store').status).toBe('running');
    });

    it('should ignore what an earlier start of a service does once it started again', async () => {
      listenAll();
      const run = createRun({ preview: { setup: [], services: [{ ...ADMIN, dependsOn: [] }] } });
      run.open('admin');
      await settle();
      const first = processOf('vite --port 5200');
      first.exit(1);
      await settle();

      await run.retry('admin');
      await settle();
      first.exit(2);

      expect(first.stopped).toBe(false);
      expect(stateOf(run, 'admin').status).toBe('running');
    });

    it('should fail a service whose port cannot be found', async () => {
      network.findError = new Error('no free port');
      const run = createRun({ preview: { setup: [], services: [{ ...ADMIN, dependsOn: [] }] } });

      run.open('admin');
      await settle();

      expect(stateOf(run, 'admin')).toMatchObject({ status: 'failed', error: 'The preview could not start: no free port', code: 'preview.startFailed' });
      expect(processes.started).toHaveLength(0);
    });

    it('should fail a service whose process cannot start', async () => {
      rs.spyOn(processes, 'start').mockImplementation(() => {
        throw Object.assign(new Error('spawn E2BIG with s3cret-value'), { code: 'E2BIG' });
      });
      const run = createRun({ preview: { setup: [], services: [{ ...ADMIN, dependsOn: [] }] } });

      run.open('admin');
      await settle();

      expect(stateOf(run, 'admin')).toMatchObject({ status: 'failed', error: 'The preview could not start: E2BIG', code: 'preview.startFailed' });
      expect(JSON.stringify([run.snapshot(), failures])).not.toContain('s3cret-value');
      expect(failures).toEqual([{ service: 'admin', failure: expect.objectContaining({ text: 'The preview could not start: E2BIG' }) }]);
    });

    it('should report UNKNOWN for a process that cannot start with an error that has no string code', async () => {
      rs.spyOn(processes, 'start').mockImplementation(() => {
        throw new Error('spawn failed with s3cret-value');
      });
      const run = createRun({ preview: { setup: [], services: [{ ...ADMIN, dependsOn: [] }] } });

      run.open('admin');
      await settle();

      expect(stateOf(run, 'admin')).toMatchObject({ status: 'failed', error: 'The preview could not start: UNKNOWN' });
    });

    it('should fail and end a service that never listens', async () => {
      const run = createRun({ preview: { setup: [], services: [{ ...ADMIN, dependsOn: [] }] } });
      run.open('admin');
      await settle();

      await rs.advanceTimersByTimeAsync(START_TIMEOUT_MS);
      await settle();

      expect(stateOf(run, 'admin')).toMatchObject({ status: 'failed', error: 'The service did not answer on port 5200 within 60 seconds', code: 'preview.serviceSilent' });
      expect(processOf('vite --port 5200').stopped).toBe(true);
    });

    it('should fail and end a web service whose proxy cannot start', async () => {
      listenAll();
      proxies.nextError = new Error('EADDRINUSE');
      const run = createRun({ preview: { setup: [], services: [{ ...ADMIN, dependsOn: [] }] } });

      run.open('admin');
      await settle();

      expect(stateOf(run, 'admin')).toMatchObject({ status: 'failed', error: 'The preview proxy could not start: EADDRINUSE', code: 'preview.proxyFailed' });
      expect(processOf('vite --port 5200').stopped).toBe(true);
    });

    it('should close a proxy that started after the preview stopped', async () => {
      listenAll();
      let release: (proxy: IPreviewProxy) => void = () => undefined;
      const proxy = { port: 6200, issueTicket: () => 'ticket', close: rs.fn(async () => undefined) };
      rs.spyOn(proxies, 'start').mockReturnValue(new Promise((resolve) => {
        release = resolve;
      }));
      const run = createRun({ preview: { setup: [], services: [{ ...ADMIN, dependsOn: [] }] } });
      run.open('admin');
      await settle();

      await run.stop();
      release(proxy);
      await settle();

      expect(proxy.close).toHaveBeenCalled();
    });

    it('should keep a project folder\'s ports, take a new one when it is taken and put the proxy next to it', async () => {
      listenAll();
      network.listening.add(5300);
      network.takenPorts.add(5301);
      const run = createRun({ preferredPorts: new Map([['api', 5300], ['store', 5301]]) });

      run.open('store');
      await settle();

      expect(processes.started.map(process => process.options.port)).toEqual([5200, 5300, 5201]);
      expect(allocated).toEqual([['db', 5200], ['store', 5201]]);
      expect(proxies.started[0].port).toBe(5202);
    });

    it('should issue a ticket for the proxy of a running web service only', async () => {
      listenAll();
      const run = createRun();
      run.open('store');
      await settle();

      expect(run.issueTicket('store', 'localhost')).toEqual({ proxyPort: 6200, ticket: 'ticket-6200-1' });
      expect(run.issueTicket('api', 'localhost')).toBeUndefined();
      expect(run.issueTicket('admin', 'localhost')).toBeUndefined();
      expect(run.bundleDirectory('store')).toBeUndefined();
    });

    it('should end every process and proxy on stop, and ignore what they do after', async () => {
      listenAll();
      const run = createRun();
      run.open('store');
      await settle();

      await run.stop();
      processOf('pnpm dev --port 5201').exit(1);

      expect(processes.started.every(process => process.stopped)).toBe(true);
      expect(proxies.started[0].closed).toBe(true);
      expect(stateOf(run, 'api').status).toBe('running');
    });
  });

  describe('variables', () => {
    const preview: ProjectPreview = {
      setup: [INSTALL],
      services: [DB, { ...API, cleanupCommand: 'docker rm -f shop-api', prepareCommand: 'pnpm migrate' }, { ...STORE, dependsOn: [] }],
    };

    async function openApi(run: PreviewRun): Promise<void> {
      run.open('api');
      await settle();
      processOf('pnpm install').exit(0);
      await settle();
      processOf('docker rm -f shop-api').exit(0);
      await settle();
      processOf('pnpm migrate').exit(0);
      await settle();
    }

    it('should give the cleanup, the preparation and the command of a service its variables and no other service', async () => {
      listenAll();
      variables = { api: { DATABASE_URL: 'mysql://db', STRIPE_KEY: 'sk_test' }, store: { VITE_KEY: 'public' } };
      const run = createRun({ preview });

      await openApi(run);

      expect(processOf('docker rm -f shop-api').options.variables).toEqual({ DATABASE_URL: 'mysql://db', STRIPE_KEY: 'sk_test' });
      expect(processOf('pnpm migrate').options.variables).toEqual({ DATABASE_URL: 'mysql://db', STRIPE_KEY: 'sk_test' });
      expect(processOf('pnpm dev --port 5201').options.variables).toEqual({ DATABASE_URL: 'mysql://db', STRIPE_KEY: 'sk_test' });
      expect(processOf('docker compose run --rm --no-deps -p 127.0.0.1:5200:5432 db').options.variables).toEqual({});
      expect(processes.started.map(process => process.options.command)).not.toContain('vite --port 5202 --api 5201');
    });

    it('should give a setup step no variables', async () => {
      variables = { api: { STRIPE_KEY: 'sk_test' }, store: { VITE_KEY: 'public' } };
      const run = createRun({ preview });

      run.open('api');
      await settle();

      expect(processOf('pnpm install').options.variables).toEqual({});
    });

    it('should pass equal variables to the cleanup, the preparation and the command of a start, and the new values on a retry', async () => {
      listenAll();
      variables = { api: { STRIPE_KEY: 'sk_test' } };
      const run = createRun({ preview });
      await openApi(run);
      const passed = processOf('pnpm dev --port 5201').options.variables;

      expect(passed).toEqual({ STRIPE_KEY: 'sk_test' });
      expect(processOf('pnpm migrate').options.variables).toEqual(passed);

      variables = { api: { STRIPE_KEY: 'sk_live' } };
      processOf('pnpm dev --port 5201').exit(1);
      await settle();
      network.listening.delete(5201);
      await run.retry('api');

      expect(stateOf(run, 'api').status).toBe('waiting');
      await settle();
      processOf('docker rm -f shop-api').exit(0);
      await settle();
      expect(processOf('docker rm -f shop-api').options.variables).toEqual({ STRIPE_KEY: 'sk_live' });
    });

    it('should give the build of a bundled service its variables', async () => {
      variables = { store: { VITE_RECAPTCHA_SITE_KEY: 'site' } };
      const run = createRun({ mode: 'bundled', preview });

      run.open('store');
      await settle();
      processOf('pnpm install').exit(0);
      await settle();

      expect(processOf('pnpm build').options.variables).toEqual({ VITE_RECAPTCHA_SITE_KEY: 'site' });
    });

    describe('applied', () => {
      const secret = (value: string) => ({ api: { STRIPE_KEY: value } });
      const startsOf = (command: string) => processes.started.filter(process => process.options.command === command);

      it('should start a running dev service again with the new variables, leaving the others and the definition alone', async () => {
        listenAll();
        variables = secret('sk_test');
        const run = createRun({ preview });
        await openApi(run);
        const before = processOf('pnpm dev --port 5201');
        const startedBefore = processes.started.length;

        variables = secret('sk_live');
        run.applyVariables();
        expect(stateOf(run, 'api').status).toBe('waiting');
        await settle();
        processOf('docker rm -f shop-api').exit(0);
        await settle();
        processOf('pnpm migrate').exit(0);
        await settle();

        expect(before.stopped).toBe(true);
        expect(startsOf('pnpm dev --port 5201')).toHaveLength(2);
        expect(processOf('pnpm dev --port 5201').options.variables).toEqual({ STRIPE_KEY: 'sk_live' });
        expect(processes.started.slice(startedBefore).map(process => process.options.command)).not.toContain('docker compose run --rm --no-deps -p 127.0.0.1:5200:5432 db');
        expect(stateOf(run, 'db').status).toBe('running');
        expect(run.definition).toBe(preview);
      });

      it('should start nothing again while the variables its current start passed are the ones it would pass now', async () => {
        listenAll();
        variables = secret('sk_test');
        const run = createRun({ preview });
        await openApi(run);
        const startedBefore = processes.started.length;

        variables = secret('sk_test');
        run.applyVariables();
        variables = { ...secret('sk_test'), ghost: { OTHER: 'x' } };
        run.applyVariables();
        await settle();

        expect(processes.started).toHaveLength(startedBefore);
        expect(stateOf(run, 'api').status).toBe('running');
      });

      it('should start again every time the passed variables change, a value removed and put back included', async () => {
        listenAll();
        variables = secret('sk_test');
        const run = createRun({ preview });
        await openApi(run);

        variables = { api: {} };
        run.applyVariables();
        await settle();
        processOf('docker rm -f shop-api').exit(0);
        await settle();
        processOf('pnpm migrate').exit(0);
        await settle();
        expect(processOf('pnpm dev --port 5201').options.variables).toEqual({});

        variables = secret('sk_test');
        run.applyVariables();
        await settle();
        processOf('docker rm -f shop-api').exit(0);
        await settle();
        processOf('pnpm migrate').exit(0);
        await settle();
        expect(startsOf('pnpm dev --port 5201')).toHaveLength(3);
        expect(processOf('pnpm dev --port 5201').options.variables).toEqual({ STRIPE_KEY: 'sk_test' });
      });

      it('should start again a service in its cleanup or in its preparation', async () => {
        listenAll();
        variables = secret('sk_test');
        const run = createRun({ preview });
        run.open('api');
        await settle();
        processOf('pnpm install').exit(0);
        await settle();
        expect(stateOf(run, 'api')).toMatchObject({ status: 'starting', phase: 'cleanup' });

        variables = secret('sk_live');
        run.applyVariables();
        await settle();
        const cleanups = startsOf('docker rm -f shop-api');
        expect(cleanups).toHaveLength(2);
        expect(cleanups[0].stopped).toBe(true);
        expect(cleanups[1].options.variables).toEqual({ STRIPE_KEY: 'sk_live' });

        cleanups[1].exit(0);
        await settle();
        expect(stateOf(run, 'api')).toMatchObject({ status: 'starting', phase: 'prepare' });
        variables = secret('sk_test');
        run.applyVariables();
        await settle();
        expect(startsOf('pnpm migrate')[0].stopped).toBe(true);
        expect(startsOf('docker rm -f shop-api')).toHaveLength(3);
      });

      it('should leave a service that has not started a process alone, as it reads the new variables at its start', async () => {
        variables = secret('sk_test');
        const run = createRun({ preview });
        run.open('api');
        await settle();
        expect(stateOf(run, 'api').status).toBe('waiting');

        variables = secret('sk_live');
        run.applyVariables();
        await settle();
        processOf('pnpm install').exit(0);
        await settle();

        expect(startsOf('docker rm -f shop-api')).toHaveLength(1);
        expect(processOf('docker rm -f shop-api').options.variables).toEqual({ STRIPE_KEY: 'sk_live' });
      });

      it('should keep a failed service failed until a retry, which starts with the new variables', async () => {
        listenAll();
        variables = secret('sk_test');
        const run = createRun({ preview });
        await openApi(run);
        processOf('pnpm dev --port 5201').exit(1);
        await settle();
        const startedBefore = processes.started.length;

        variables = secret('sk_live');
        run.applyVariables();
        await settle();
        expect(stateOf(run, 'api').status).toBe('failed');
        expect(processes.started).toHaveLength(startedBefore);

        network.listening.delete(5201);
        await run.retry('api');
        await settle();
        processOf('docker rm -f shop-api').exit(0);
        await settle();
        expect(processOf('docker rm -f shop-api').options.variables).toEqual({ STRIPE_KEY: 'sk_live' });
      });

      it('should build a running bundled service again with the new variables, counting a revision', async () => {
        bundles.entries.add(`${FOLDER}/apps/store/out`);
        variables = { store: { VITE_KEY: 'a' } };
        const run = createRun({ mode: 'bundled', preview });
        run.open('store');
        await settle();
        processOf('pnpm install').exit(0);
        await settle();
        processOf('pnpm build').exit(0);
        await settle();
        expect(stateOf(run, 'store')).toMatchObject({ status: 'running', revision: 1 });

        variables = { store: { VITE_KEY: 'b' } };
        run.applyVariables();
        await settle();
        expect(stateOf(run, 'store')).toMatchObject({ status: 'starting', phase: 'build' });
        processOf('pnpm build').exit(0);
        await settle();

        expect(startsOf('pnpm build')).toHaveLength(2);
        expect(processOf('pnpm build').options.variables).toEqual({ VITE_KEY: 'b' });
        expect(stateOf(run, 'store')).toMatchObject({ status: 'running', revision: 2 });
      });

      it('should end a bundled build that is running and build again with the new variables', async () => {
        variables = { store: { VITE_KEY: 'a' } };
        const run = createRun({ mode: 'bundled', preview });
        run.open('store');
        await settle();
        processOf('pnpm install').exit(0);
        await settle();
        const first = processOf('pnpm build');

        variables = { store: { VITE_KEY: 'b' } };
        run.applyVariables();
        await settle();

        expect(first.stopped).toBe(true);
        expect(startsOf('pnpm build')).toHaveLength(2);
        expect(processOf('pnpm build').options.variables).toEqual({ VITE_KEY: 'b' });
      });

      it('should keep a failed bundled build failed until a retry, which builds with the new variables', async () => {
        listenAll();
        variables = { store: { VITE_KEY: 'a' } };
        const bundled = createRun({ mode: 'bundled', preview });
        bundled.open('store');
        await settle();
        processOf('pnpm install').exit(0);
        await settle();
        processOf('pnpm build').exit(2);
        await settle();
        const builds = startsOf('pnpm build').length;

        variables = { store: { VITE_KEY: 'b' } };
        bundled.applyVariables();
        await settle();

        expect(stateOf(bundled, 'store').status).toBe('failed');
        expect(startsOf('pnpm build')).toHaveLength(builds);
        await bundled.retry('store');
        await settle();
        expect(processOf('pnpm build').options.variables).toEqual({ VITE_KEY: 'b' });
      });

      it('should do nothing once the run stopped', async () => {
        listenAll();
        variables = secret('sk_test');
        const run = createRun({ preview });
        await openApi(run);
        await run.stop();
        const startedBefore = processes.started.length;

        variables = secret('sk_live');
        run.applyVariables();
        await settle();

        expect(processes.started).toHaveLength(startedBefore);
      });
    });
  });

  describe('masking', () => {
    const preview: ProjectPreview = { setup: [INSTALL], services: [{ ...ADMIN, dependsOn: [] }] };
    const adminOutput = (run: PreviewRun) => run.output({ kind: 'service', service: 'admin', phase: 'start' })?.snapshot().lines;

    it('should mask the values of the masker in the output of a setup step and of a service', async () => {
      listenAll();
      masker.replace(['s3cret-value']);
      const run = createRun({ preview });

      run.open('admin');
      await settle();
      processOf('pnpm install').print('token s3cret-value\n');
      processOf('pnpm install').exit(0);
      await settle();
      processOf('vite --port 5200').print('using s3cret-value\n');

      expect(run.output({ kind: 'setup', step: 'install' })?.snapshot().lines).toEqual(['token •••']);
      expect(adminOutput(run)).toEqual(['using •••']);
    });

    it('should mask again the output kept of the setup steps and of the services, telling the readers to start over', async () => {
      listenAll();
      const run = createRun({ preview });
      run.open('admin');
      await settle();
      processOf('pnpm install').print('token other-secret\n');
      processOf('pnpm install').exit(0);
      await settle();
      processOf('vite --port 5200').print('using other-secret\n');
      outputs.length = 0;

      masker.replace(['other-secret']);
      run.remask();

      expect(run.output({ kind: 'setup', step: 'install' })?.snapshot().lines).toEqual(['token •••']);
      expect(adminOutput(run)).toEqual(['using •••']);
      expect(outputs).toEqual(expect.arrayContaining([
        { source: { kind: 'setup', step: 'install' }, event: { kind: 'reset' } },
        { source: { kind: 'service', service: 'admin', phase: 'start' }, event: { kind: 'reset' } },
      ]));
    });
  });

  describe('setup', () => {
    const preview: ProjectPreview = { setup: [INSTALL, GENERATE], services: [{ ...ADMIN, dependsOn: [] }] };

    it('should run the setup steps in order, in their folders, before any service', async () => {
      listenAll();
      const run = createRun({ preview });

      run.open('admin');
      await settle();
      expect(run.snapshot()).toEqual({
        status: 'active',
        setup: [{ name: 'install', status: 'running' }, { name: 'generate', status: 'waiting' }],
        services: [{ name: 'admin', web: true, dependsOn: [], phases: ['start'], status: 'waiting' }],
      });
      expect(processes.started.map(process => process.options)).toEqual([{ folder: FOLDER, directory: FOLDER, command: 'pnpm install', port: null, variables: {} }]);

      processOf('pnpm install').exit(0);
      await settle();
      expect(run.snapshot()).toMatchObject({ setup: [{ name: 'install', status: 'done' }, { name: 'generate', status: 'running' }] });
      expect(processOf('pnpm prisma generate').options.directory).toBe(`${FOLDER}/apps/api`);

      processOf('pnpm prisma generate').exit(0);
      await settle();
      expect(run.snapshot()).toMatchObject({ setup: [{ status: 'done' }, { status: 'done' }], services: [{ name: 'admin', status: 'running' }] });
    });

    it('should fail at the step that stopped, keep the services waiting, and run the setup again on a retry', async () => {
      listenAll();
      const run = createRun({ preview });
      run.open('admin');
      await settle();
      processOf('pnpm install').print('ERR_PNPM_FETCH_404\n');

      processOf('pnpm install').exit(1);
      await settle();

      expect(run.snapshot()).toEqual({
        status: 'active',
        setup: [
          { name: 'install', status: 'failed', error: 'The setup step "install" stopped with exit code 1', code: 'preview.setupStoppedWithCode', params: { step: 'install', code: 1 } },
          { name: 'generate', status: 'waiting' },
        ],
        services: [{ name: 'admin', web: true, dependsOn: [], phases: ['start'], status: 'waiting' }],
      });
      expect(run.output({ kind: 'setup', step: 'install' })?.snapshot().lines).toEqual(['ERR_PNPM_FETCH_404']);
      expect(failures.map(failure => failure.service)).toEqual(['install']);

      await run.retry('admin');
      await settle();
      processOf('pnpm install').exit(0);
      await settle();
      processOf('pnpm prisma generate').exit(0);
      await settle();

      expect(stateOf(run, 'admin').status).toBe('running');
    });

    it('should say a step stopped without a code, and one that could not start, with why', async () => {
      const run = createRun({ preview });
      run.open('admin');
      await settle();

      processOf('pnpm install').exit(null);
      await settle();
      expect(run.snapshot()).toMatchObject({ setup: [{ status: 'failed', error: 'The setup step "install" stopped', code: 'preview.setupStopped' }, { status: 'waiting' }] });

      rs.spyOn(processes, 'start').mockImplementation(() => {
        throw Object.assign(new Error('spawn sh ENOENT with s3cret-value'), { code: 'ENOENT' });
      });
      await run.retry('admin');
      await settle();
      expect(run.snapshot()).toMatchObject({ setup: [{ name: 'install', status: 'failed' }, { status: 'waiting' }] });
      expect(run.output({ kind: 'setup', step: 'install' })?.snapshot().lines).toEqual(['ENOENT']);
    });

    it('should end a step that runs too long', async () => {
      const run = createRun({ preview });
      run.open('admin');
      await settle();

      await rs.advanceTimersByTimeAsync(STEP_TIMEOUT_MS);
      await settle();

      expect(run.snapshot()).toMatchObject({ setup: [{ status: 'failed', error: 'The setup step "install" did not end within 10 minutes', code: 'preview.setupTimedOut' }, { status: 'waiting' }] });
      expect(processOf('pnpm install').stopped).toBe(true);
    });

    it('should end a running step on stop and never start the services', async () => {
      const run = createRun({ preview });
      run.open('admin');
      await settle();

      await run.stop();
      processOf('pnpm install').exit(0);
      await settle();

      expect(processOf('pnpm install').stopped).toBe(true);
      expect(processes.started).toHaveLength(1);
    });

    it('should run its own setup when the setup it shared stopped', async () => {
      listenAll();
      const outcomes: SetupOutcome[] = [{ kind: 'stopped' }];
      const run = createRun({
        preview: { setup: [INSTALL], services: [{ ...ADMIN, dependsOn: [] }] },
        coordinateSetup: (_folder, progress, setup) => ({ progress, outcome: outcomes.length > 0 ? Promise.resolve(outcomes.shift()!) : setup(progress) }),
      });

      run.open('admin');
      await settle();
      processOf('pnpm install').exit(0);
      await settle();

      expect(stateOf(run, 'admin').status).toBe('running');
    });

    it('should stop waiting for a shared setup once the preview stopped', async () => {
      let finish: (outcome: SetupOutcome) => void = () => undefined;
      const run = createRun({
        preview: { setup: [INSTALL], services: [{ ...ADMIN, dependsOn: [] }] },
        coordinateSetup: (_folder, progress) => ({
          progress,
          outcome: new Promise((resolve) => {
            finish = resolve;
          }),
        }),
      });
      run.open('admin');
      await settle();

      await run.stop();
      finish({ kind: 'done' });
      await settle();

      expect(processes.started).toHaveLength(0);
    });

    it('should go on after a few runs of a setup that rewrites a manifest every time', async () => {
      listenAll();
      let stamp = 0;
      rs.spyOn(fingerprints, 'fingerprint').mockImplementation(async () => `fp-${stamp++}`);
      const run = createRun({ preview: { setup: [INSTALL], services: [{ ...ADMIN, dependsOn: [] }] } });
      run.open('admin');

      for (let attempt = 0; attempt <= SETUP_RERUNS_FOR_CHANGES; attempt += 1) {
        await settle();
        processOf('pnpm install').exit(0);
      }
      await settle();

      expect(processes.started.filter(process => process.options.command === 'pnpm install')).toHaveLength(SETUP_RERUNS_FOR_CHANGES + 1);
      expect(stateOf(run, 'admin').status).toBe('running');
    });

    it('should run the setup again when a manifest changed while it ran', async () => {
      listenAll();
      const run = createRun({ preview: { setup: [INSTALL], services: [{ ...ADMIN, dependsOn: [] }] } });
      run.open('admin');
      await settle();

      fingerprints.defaultFingerprint = 'fp-changed';
      processOf('pnpm install').exit(0);
      await settle();
      expect(processes.started.map(process => process.options.command)).toEqual(['pnpm install', 'pnpm install']);

      processOf('pnpm install').exit(0);
      await settle();
      expect(stateOf(run, 'admin').status).toBe('running');
    });
  });

  describe('dependencies that change', () => {
    const preview: ProjectPreview = { setup: [INSTALL, GENERATE], services: [{ ...ADMIN, dependsOn: [] }] };

    function changeDependencies(): void {
      fingerprints.defaultFingerprint = 'fp-changed';
    }

    async function runningRun(): Promise<PreviewRun> {
      listenAll();
      const run = createRun({ preview });
      run.open('admin');
      await settle();
      processOf('pnpm install').exit(0);
      await settle();
      processOf('pnpm prisma generate').exit(0);
      await settle();
      return run;
    }

    it('should run the setup again on a retry once the manifests changed since it was done, keeping the services that run', async () => {
      const run = await runningRun();
      const first = processOf('vite --port 5200');

      fingerprints.byFolder.set(`${FOLDER}/apps/api`, 'fp-changed');
      await run.retry('admin');
      await settle();

      expect(first.stopped).toBe(false);
      expect(run.snapshot()).toMatchObject({ setup: [{ name: 'install', status: 'running' }, { status: 'waiting' }], services: [{ name: 'admin', status: 'running' }] });
      processOf('pnpm install').exit(0);
      await settle();
      processOf('pnpm prisma generate').exit(0);
      await settle();
      expect(processes.started.map(process => process.options.command)).toEqual(['pnpm install', 'pnpm prisma generate', 'vite --port 5200', 'pnpm install', 'pnpm prisma generate']);
    });

    it('should start again after the new setup the services that had failed', async () => {
      const run = await runningRun();
      processOf('vite --port 5200').exit(1);
      await settle();

      fingerprints.defaultFingerprint = 'fp-changed';
      await run.retry('admin');
      await settle();
      processOf('pnpm install').exit(0);
      await settle();
      processOf('pnpm prisma generate').exit(0);
      await settle();

      expect(processes.started.filter(process => process.options.command === 'vite --port 5200')).toHaveLength(2);
      expect(stateOf(run, 'admin').status).toBe('running');
    });

    it('should start again a service that failed while the setup ran again, once it ends', async () => {
      const run = await runningRun();
      changeDependencies();

      await run.retry('admin');
      await settle();
      processOf('vite --port 5200').exit(1);
      await settle();
      expect(stateOf(run, 'admin').status).toBe('failed');
      processOf('pnpm install').exit(0);
      await settle();
      processOf('pnpm prisma generate').exit(0);
      await settle();

      expect(processes.started.filter(process => process.options.command === 'vite --port 5200')).toHaveLength(2);
    });

    it('should start nothing again when the setup run again fails, keeping what runs', async () => {
      const run = await runningRun();
      processOf('vite --port 5200').exit(1);
      await settle();
      changeDependencies();

      await run.retry('admin');
      await settle();
      processOf('pnpm install').exit(1);
      await settle();

      expect(processes.started.filter(process => process.options.command === 'vite --port 5200')).toHaveLength(1);
      expect(run.snapshot()).toMatchObject({ setup: [{ name: 'install', status: 'failed' }, { status: 'waiting' }] });
    });

    it('should run the setup again once for two retries that overlap', async () => {
      const run = await runningRun();
      changeDependencies();

      await Promise.all([run.retry('admin'), run.retry('admin')]);
      await settle();

      expect(processes.started.filter(process => process.options.command === 'pnpm install')).toHaveLength(2);
    });

    it('should not tell that the dependencies changed from a check a retry overtook', async () => {
      const run = await runningRun();
      const read = deferred<string>();
      rs.spyOn(fingerprints, 'fingerprint').mockReturnValueOnce(read.promise);

      run.open('admin');
      changeDependencies();
      await run.retry('admin');
      read.resolve('fp-changed');
      await settle();

      expect(run.snapshot()).not.toHaveProperty('dependenciesChanged');
    });

    it('should stop telling that the dependencies changed after a retry that finds them as the setup left them', async () => {
      const run = await runningRun();
      changeDependencies();
      run.open('admin');
      await settle();
      expect(run.snapshot()).toMatchObject({ dependenciesChanged: true });

      fingerprints.defaultFingerprint = 'fp-initial';
      await run.retry('admin');

      expect(run.snapshot()).not.toHaveProperty('dependenciesChanged');
    });

    it('should tell when it opens that the dependencies changed, and stop telling once a retry runs the setup again', async () => {
      const run = await runningRun();
      run.open('admin');
      await settle();
      expect(run.snapshot()).not.toHaveProperty('dependenciesChanged');

      fingerprints.defaultFingerprint = 'fp-changed';
      const before = changes;
      run.open('admin');
      await settle();
      expect(run.snapshot()).toMatchObject({ dependenciesChanged: true });
      expect(changes).toBe(before + 1);
      run.open('admin');
      await settle();
      expect(changes).toBe(before + 1);

      await run.retry('admin');
      expect(run.snapshot()).not.toHaveProperty('dependenciesChanged');
    });

    it('should not run the setup yet again on a retry while the setup it ran again still runs', async () => {
      const run = await runningRun();
      fingerprints.defaultFingerprint = 'fp-changed';

      await run.retry('admin');
      await settle();
      await run.retry('admin');
      run.open('admin');
      await settle();

      expect(processes.started.filter(process => process.options.command === 'pnpm install')).toHaveLength(2);
      expect(run.snapshot()).not.toHaveProperty('dependenciesChanged');
    });

    it('should start nothing again on a retry when the manifests read the same and nothing failed', async () => {
      const run = await runningRun();

      await run.retry('admin');
      await settle();

      expect(processes.started).toHaveLength(3);
    });

    it('should not take manifests that change while the setup runs for a change since it was done', async () => {
      const run = createRun({ preview });
      run.open('admin');
      await settle();

      fingerprints.defaultFingerprint = 'fp-changed';
      await run.retry('admin');
      await settle();

      expect(processes.started.map(process => process.options.command)).toEqual(['pnpm install']);
    });

    it('should start nothing when it stopped while it read the manifests for a retry', async () => {
      const run = await runningRun();
      const read = deferred<string>();
      rs.spyOn(fingerprints, 'fingerprint').mockReturnValue(read.promise);

      const retrying = run.retry('admin');
      await run.stop();
      const changesWhenStopped = changes;
      read.resolve('fp-changed');
      await retrying;
      await settle();

      expect(processes.started).toHaveLength(3);
      expect(changes).toBe(changesWhenStopped);
    });
  });

  describe('bundled', () => {
    it('should build the opened web service alone, with no cleanup, and serve what it wrote', async () => {
      bundles.entries.add(`${FOLDER}/apps/store/out`);
      const run = createRun({ mode: 'bundled', preview: { setup: [INSTALL], services: [DB, API, { ...STORE, cleanupCommand: 'docker rm -f shop-store' }, ADMIN] } });

      run.open('store');
      await settle();
      processOf('pnpm install').exit(0);
      await settle();
      expect(stateOf(run, 'store')).toEqual({ name: 'store', web: true, dependsOn: ['api'], phases: ['build'], status: 'starting', phase: 'build' });

      processOf('pnpm build').exit(0);
      await settle();

      expect(processes.started.map(process => process.options)).toEqual([
        { folder: FOLDER, directory: FOLDER, command: 'pnpm install', port: null, variables: {} },
        { folder: FOLDER, directory: `${FOLDER}/apps/store`, command: 'pnpm build', port: null, variables: {} },
      ]);
      expect(run.snapshot()).toEqual({ status: 'active', setup: [{ name: 'install', status: 'done' }], services: [{ name: 'store', web: true, dependsOn: ['api'], phases: ['build'], status: 'running', revision: 1 }] });
      expect(run.bundleDirectory('store')).toBe(`${FOLDER}/apps/store/out`);

      fingerprints.defaultFingerprint = 'fp-changed';
      await run.retry('store');
      await settle();
      expect(processes.started).toHaveLength(2);
    });

    it('should count each rebuild, and open a service that does not run yet', async () => {
      bundles.entries.add(`${FOLDER}/apps/admin/dist`);
      const run = createRun({ mode: 'bundled' });

      run.rebuild('admin');
      await settle();
      processOf('pnpm build').exit(0);
      await settle();
      run.rebuild('admin');
      await settle();
      processOf('pnpm build').exit(0);
      await settle();

      expect(stateOf(run, 'admin')).toMatchObject({ status: 'running', revision: 2 });
    });

    it('should fail a build that stops, ends with a code, writes no page or runs too long', async () => {
      const run = createRun({ mode: 'bundled' });
      run.open('admin');
      await settle();

      processOf('pnpm build').exit(2);
      await settle();
      expect(stateOf(run, 'admin')).toMatchObject({ status: 'failed', phase: 'build', error: 'The build stopped with exit code 2' });

      await run.retry('admin');
      await settle();
      processOf('pnpm build').exit(null);
      await settle();
      expect(stateOf(run, 'admin')).toMatchObject({ status: 'failed', error: 'The build stopped' });

      await run.retry('admin');
      await settle();
      processOf('pnpm build').exit(0);
      await settle();
      expect(stateOf(run, 'admin')).toMatchObject({ status: 'failed', error: `The build wrote no index.html in ${FOLDER}/apps/admin/dist` });

      await run.retry('admin');
      await settle();
      await rs.advanceTimersByTimeAsync(STEP_TIMEOUT_MS);
      await settle();
      expect(stateOf(run, 'admin')).toMatchObject({ status: 'failed', error: 'The build did not end within 10 minutes' });
    });

    it('should fail a service that has no build command without starting a process', async () => {
      const run = createRun({ mode: 'bundled', preview: { setup: [], services: [{ ...ADMIN, buildCommand: null }] } });

      run.open('admin');
      await settle();

      expect(processes.started).toHaveLength(0);
      expect(stateOf(run, 'admin')).toMatchObject({ status: 'failed', phase: 'build', error: 'Service "admin" has no build command, so it has no bundled preview', code: 'preview.noBuildCommand', params: { service: 'admin' } });
    });

    it('should ignore a build that ends after the preview stopped', async () => {
      bundles.entries.add(`${FOLDER}/apps/admin/dist`);
      const run = createRun({ mode: 'bundled' });
      run.open('admin');
      await settle();

      await run.stop();
      processOf('pnpm build').exit(0);
      await settle();

      expect(stateOf(run, 'admin').status).toBe('starting');
    });
  });

  it('should start nothing before the run it replaces has ended', async () => {
    listenAll();
    const ended = deferred<void>();
    const run = new PreviewRun(
      { folder: FOLDER, mode: 'dev', preview: { setup: [], services: [{ ...ADMIN, dependsOn: [] }] }, previousEnded: ended.promise },
      { processes, network, proxies, bundles, fingerprints, proxyHost: '127.0.0.1', proxySessionTtlMs: () => 1_000, variables: () => ({}), masker, coordinateSetup: (_folder, progress, setup) => ({ progress, outcome: setup(progress) }), onChange: () => undefined, onOutput: () => undefined, onActivity: () => undefined, onFailure: () => undefined },
    );

    run.open('admin');
    await settle();
    expect(processes.started).toHaveLength(0);

    ended.resolve();
    await settle();
    expect(stateOf(run, 'admin').status).toBe('running');
  });

  it('should tell a dependency failure without the output of an earlier start', async () => {
    listenAll();
    const run = createRun({ preview: { setup: [], services: [DB, { ...API, directory: null }] } });
    run.open('api');
    await settle();
    processOf('pnpm dev --port 5201').print('TypeError: crash');
    processOf('pnpm dev --port 5201').exit(1);
    processOf('docker compose run --rm --no-deps -p 127.0.0.1:5200:5432 db').exit(1);
    await settle();
    network.listening.delete(5200);

    await run.retry('api');
    await settle();
    processOf('docker compose run --rm --no-deps -p 127.0.0.1:5200:5432 db').exit(1);
    await settle();

    expect(stateOf(run, 'api')).toMatchObject({ status: 'failed', code: 'preview.dependencyFailed' });
    expect(run.output({ kind: 'service', service: 'api', phase: 'start' })?.snapshot().lines).toEqual([]);
  });

  describe('what ends after the preview stopped', () => {
    const preview: ProjectPreview = { setup: [], services: [{ ...ADMIN, dependsOn: [] }] };

    it('should start no process for a port found after it stopped', async () => {
      const found = deferred<void>();
      network.holdFind = found.promise;
      const run = createRun({ preview });
      run.open('admin');
      await settle();

      await run.stop();
      found.resolve();
      await settle();

      expect(processes.started).toHaveLength(0);
    });

    it('should start no proxy for a service that listened after it stopped', async () => {
      const listening = deferred<boolean>();
      rs.spyOn(network, 'isListening').mockReturnValue(listening.promise);
      const run = createRun({ preview });
      run.open('admin');
      await settle();

      await run.stop();
      listening.resolve(true);
      await settle();

      expect(proxies.started).toHaveLength(0);
    });

    it('should stop polling a service whose process ended while it waited', async () => {
      const run = createRun({ preview });
      run.open('admin');
      await settle();
      const polls = rs.spyOn(network, 'isListening');

      processOf('vite --port 5200').exit(1);
      await rs.advanceTimersByTimeAsync(READY_POLL_INTERVAL_MS * 3);

      expect(polls).not.toHaveBeenCalled();
      expect(stateOf(run, 'admin').status).toBe('failed');
    });

    it('should not serve a build whose page was checked after it stopped', async () => {
      const checked = deferred<boolean>();
      rs.spyOn(bundles, 'hasEntry').mockReturnValue(checked.promise);
      const run = createRun({ mode: 'bundled', preview });
      run.open('admin');
      await settle();
      processOf('pnpm build').exit(0);
      await settle();

      await run.stop();
      checked.resolve(true);
      await settle();

      expect(run.bundleDirectory('admin')).toBeUndefined();
    });

    it('should start no service when it stopped while it read the manifests after its setup', async () => {
      const run = createRun({ preview: { setup: [INSTALL], services: preview.services } });
      run.open('admin');
      await settle();
      const read = deferred<string>();
      rs.spyOn(fingerprints, 'fingerprint').mockReturnValue(read.promise);
      processOf('pnpm install').exit(0);
      await settle();

      await run.stop();
      read.resolve('fp-initial');
      await settle();

      expect(processes.started.map(process => process.options.command)).toEqual(['pnpm install']);
    });
  });
});
