import { Logger } from '@nestjs/common';

import type { PreviewService, ProjectPreview } from '../../projects/models/project-preview.model.js';
import { StubProjectPreviewPort, StubProjectVariablesPort } from '../../projects/testing/stub-project-ports.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { StubFileFingerprintPort } from '../../workspace/testing/stub-file-fingerprint.port.js';
import type { PreviewOutputChange } from '../models/preview-output.model.js';
import type { PreviewState } from '../models/preview-state.model.js';
import { StubPreviewBundlePort, StubPreviewNetworkPort, StubPreviewProcessPort } from '../testing/stub-preview-ports.js';
import { StubPreviewProxyPort } from '../testing/stub-preview-proxy.js';

import { PreviewOutputService } from './preview-output.service.js';
import { type PreviewStartRequest, PreviewRunsService } from './preview-runs.service.js';
import { PreviewVariablesService } from './preview-variables.service.js';


const FOLDER = '/workspaces/shop';
const TASK_FOLDER = '/workspaces/.worktrees/web-1/T-1';
const IDLE_MS = 10_000;

const WEB: PreviewService = {
  name: 'web',
  command: 'vite --port {port}',
  directory: null,
  web: true,
  dependsOn: [],
  cleanupCommand: null,
  prepareCommand: null,
  buildCommand: 'pnpm build',
  outputDir: null,
};
const PREVIEW: ProjectPreview = { setup: [{ name: 'install', command: 'pnpm install', directory: null }], services: [WEB] };

async function settle(): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) {
    await rs.advanceTimersByTimeAsync(0);
  }
}

describe('PreviewRunsService', () => {
  let processes: StubPreviewProcessPort;
  let network: StubPreviewNetworkPort;
  let proxies: StubPreviewProxyPort;
  let bundles: StubPreviewBundlePort;
  let settings: StubRuntimeSettings;
  let fingerprints: StubFileFingerprintPort;
  let variablesPort: StubProjectVariablesPort;
  let outputs: PreviewOutputService;
  let runs: PreviewRunsService;
  let changes: PreviewState[];

  beforeEach(() => {
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    processes = new StubPreviewProcessPort();
    network = new StubPreviewNetworkPort();
    network.listening.add(5200);
    proxies = new StubPreviewProxyPort();
    bundles = new StubPreviewBundlePort();
    settings = new StubRuntimeSettings({ PREVIEW_IDLE_TIMEOUT_MS: IDLE_MS });
    fingerprints = new StubFileFingerprintPort();
    outputs = new PreviewOutputService();
    variablesPort = new StubProjectVariablesPort(new StubProjectPreviewPort());
    runs = new PreviewRunsService(processes, network, proxies, bundles, settings, fingerprints, outputs, new PreviewVariablesService(variablesPort));
    changes = [];
    runs.onChange(state => changes.push(state));
  });

  afterEach(() => {
    rs.useRealTimers();
    rs.restoreAllMocks();
  });

  function request(fields: Partial<PreviewStartRequest> = {}): PreviewStartRequest {
    return { folder: FOLDER, project: 'shop', mode: 'dev', preview: PREVIEW, service: 'web', action: 'open', ...fields };
  }

  async function running(fields: Partial<PreviewStartRequest> = {}): Promise<void> {
    await runs.start(request(fields));
    await settle();
    processes.started.filter(process => process.options.command === 'pnpm install').at(-1)?.exit(0);
    await settle();
  }

  async function store(project: string, service: string, values: Record<string, string>): Promise<void> {
    await variablesPort.update(project, () => ({
      change: { services: [service], rows: Object.entries(values).map(([key, value]) => ({ service, key, value })) },
      result: undefined,
    }));
  }

  describe('variables', () => {
    it('should give a service the variables that have a value', async () => {
      await store('shop', 'web', { STRIPE_KEY: 'sk_test', EMPTY: '' });

      await running();

      expect(processes.started.find(process => process.options.command === 'vite --port 5200')!.options.variables).toEqual({ STRIPE_KEY: 'sk_test' });
    });

    it('should give the run of a task folder the values of its project', async () => {
      await store('shop', 'web', { STRIPE_KEY: 'sk_test' });
      const task = { conversationId: 'web-1', taskId: 'T-1' };

      await running({ folder: TASK_FOLDER, task });

      expect(processes.started.find(process => process.options.command === 'vite --port 5200')!.options).toMatchObject({ folder: TASK_FOLDER, variables: { STRIPE_KEY: 'sk_test' } });
    });

    it('should pass no variables when the project has none stored', async () => {
      await running();

      expect(processes.started.find(process => process.options.command === 'vite --port 5200')!.options.variables).toEqual({});
    });

    describe('masked', () => {
      const WEB_LOG = { kind: 'service', service: 'web', phase: 'start' } as const;
      const INSTALL = { kind: 'setup', step: 'install' } as const;
      const printed = () => processes.started.find(process => process.options.command === 'vite --port 5200')!;

      it('should mask a printed value in what a reader snapshots, hears and in the setup output, the value of a hidden service included', async () => {
        await store('shop', 'web', { API_KEY: 's3cret-value', FLAG: 'on', COUNT: '1', FLAG2: 'true', SHORT: 'abc', FIVE: 'abcde' });
        await store('shop', 'mysql', { PASSWORD: 'hidden-password' });
        const heard: PreviewOutputChange[] = [];
        outputs.watch(FOLDER, 'dev', WEB_LOG, change => heard.push(change));

        await runs.start(request());
        await settle();
        processes.started[0].print('installing with hidden-password\n');
        processes.started[0].exit(0);
        await settle();
        printed().print('s3cret-value hidden-password FLAG=on N=1 T=true SHORT=abc FIVE=abcde\n');

        const expected = ['••• ••• FLAG=on N=1 T=true SHORT=abc FIVE=•••'];
        expect(outputs.snapshot(FOLDER, 'dev', WEB_LOG)).toEqual({ kind: 'reset', lines: expected, cut: false });
        expect(heard.at(-1)).toEqual({ kind: 'append', lines: expected });
        expect(outputs.snapshot(FOLDER, 'dev', INSTALL)).toMatchObject({ lines: ['installing with •••'] });
      });

      it('should mask only the lines of a multi-line value that are over 4 characters', async () => {
        await store('shop', 'web', { CREDENTIALS: '{\n  "key": "abcdef123456"\n}' });

        await running();
        printed().print('{\n  "key": "abcdef123456"\n}\n');

        expect(outputs.snapshot(FOLDER, 'dev', WEB_LOG)).toMatchObject({ lines: ['{', '  •••', '}'] });
      });

      it('should send no reset for a save that changes no masked text, and one for a save that does', async () => {
        await store('shop', 'web', { API_KEY: 's3cret-value' });
        const heard: PreviewOutputChange[] = [];
        outputs.watch(FOLDER, 'dev', WEB_LOG, change => heard.push(change));
        await running();
        printed().print('s3cret-value\n');
        heard.length = 0;

        await store('shop', 'web', { API_KEY: 's3cret-value', NEW_KEY: '' });
        await store('shop', 'hidden', { SHORT: 'abc' });
        await runs.applyVariables('shop');
        await settle();
        expect(heard.filter(change => change.kind === 'reset')).toEqual([]);

        await store('shop', 'hidden', { SHORT: 'abc', OTHER: 'other-secret' });
        await runs.applyVariables('shop');
        await settle();
        expect(heard.filter(change => change.kind === 'reset')).toHaveLength(1);
      });

      it('should mask again with a reset when a value changes, and mask a later print as the stored set says', async () => {
        await store('shop', 'web', { API_KEY: 's3cret-value' });
        const heard: PreviewOutputChange[] = [];
        outputs.watch(FOLDER, 'dev', WEB_LOG, change => heard.push(change));
        await running();
        printed().print('s3cret-value\nother-secret\n');
        heard.length = 0;

        await store('shop', 'web', { API_KEY: 'other-secret' });
        await runs.applyVariables('shop');
        await settle();

        expect(heard[0]).toEqual({ kind: 'reset', lines: ['•••', '•••'], cut: false });
        processes.started.filter(process => process.options.command === 'vite --port 5200').at(-1)!.print('s3cret-value other-secret\n');
        expect(outputs.snapshot(FOLDER, 'dev', WEB_LOG)).toMatchObject({ lines: ['s3cret-value •••'] });
      });
    });

    describe('applied', () => {
      const API: PreviewService = { ...WEB, name: 'api', web: false, command: 'node api.js', buildCommand: null };
      const TWO: ProjectPreview = { setup: [], services: [WEB, API] };
      const task = { conversationId: 'web-1', taskId: 'T-1' };
      const startsOf = (command: string) => processes.started.filter(process => process.options.command === command);

      async function openBoth(fields: Partial<PreviewStartRequest> = {}): Promise<void> {
        await runs.start(request({ preview: TWO, service: 'web', ...fields }));
        await runs.start(request({ preview: TWO, service: 'api', ...fields }));
        await settle();
      }

      it('should start again only the service whose passed variables changed, in every run of the project', async () => {
        network.listening.add(5201);
        await store('shop', 'api', { API_SECRET: 'one' });
        await openBoth();
        await openBoth({ folder: TASK_FOLDER, task });
        const web = startsOf('vite --port 5200');
        expect(startsOf('node api.js')).toHaveLength(2);

        await store('shop', 'api', { API_SECRET: 'two' });
        await runs.applyVariables('shop');
        await settle();

        expect(startsOf('node api.js')).toHaveLength(4);
        expect(startsOf('node api.js').map(process => process.stopped)).toEqual([true, true, false, false]);
        expect(startsOf('node api.js').slice(2).map(process => process.options.variables)).toEqual([{ API_SECRET: 'two' }, { API_SECRET: 'two' }]);
        expect(startsOf('vite --port 5200')).toEqual(web);
        expect(web.every(process => !process.stopped)).toBe(true);
      });

      it('should start nothing again for a save that changes nothing that is passed', async () => {
        await store('shop', 'api', { API_SECRET: 'one' });
        await openBoth();
        const startedBefore = processes.started.length;

        await store('shop', 'api', { API_SECRET: 'one', NEW_KEY: '' });
        await runs.applyVariables('shop');
        await store('shop', 'hidden', { OTHER: 'x' });
        await runs.applyVariables('shop');
        await settle();

        expect(processes.started).toHaveLength(startedBefore);
      });

      it('should start the service again for every change of a value, empty included, and when an empty key is filled', async () => {
        await store('shop', 'api', { API_SECRET: 'one' });
        await openBoth();

        await store('shop', 'api', { API_SECRET: '' });
        await runs.applyVariables('shop');
        await settle();
        expect(startsOf('node api.js').at(-1)!.options.variables).toEqual({});

        await store('shop', 'api', { API_SECRET: 'one' });
        await runs.applyVariables('shop');
        await settle();
        expect(startsOf('node api.js')).toHaveLength(3);
        expect(startsOf('node api.js').at(-1)!.options.variables).toEqual({ API_SECRET: 'one' });
      });

      it('should keep the same run and report no stop when the preview is started again after a change', async () => {
        await store('shop', 'api', { API_SECRET: 'one' });
        await openBoth();
        const startedBefore = processes.started.length;

        await store('shop', 'api', { API_SECRET: 'two' });
        await runs.applyVariables('shop');
        await runs.start(request({ preview: TWO, service: 'api' }));
        await settle();

        expect(changes.filter(state => state.run.status === 'stopped')).toEqual([]);
        expect(runs.state(FOLDER, 'shop', 'dev').run.status).toBe('active');
        expect(processes.started.length - startedBefore).toBe(1);
      });

      it('should build a bundled run again and start a dev run of the same project again without a build', async () => {
        bundles.entries.add(`${FOLDER}/dist`);
        await store('shop', 'web', { VITE_KEY: 'a' });
        await running({ mode: 'bundled' });
        processes.started.at(-1)!.exit(0);
        await settle();
        await running();
        const builds = startsOf('pnpm build').length;

        await store('shop', 'web', { VITE_KEY: 'b' });
        await runs.applyVariables('shop');
        await settle();

        expect(startsOf('pnpm build')).toHaveLength(builds + 1);
        expect(startsOf('pnpm build').at(-1)!.options.variables).toEqual({ VITE_KEY: 'b' });
        expect(startsOf('vite --port 5200')).toHaveLength(2);
        expect(startsOf('vite --port 5200').at(-1)!.options.variables).toEqual({ VITE_KEY: 'b' });
      });

      it('should leave the runs of another project alone', async () => {
        await running();
        await store('other', 'web', { K: 'v' });
        const read = rs.spyOn(variablesPort, 'all');
        const startedBefore = processes.started.length;

        await runs.applyVariables('other');
        await settle();

        expect(read).not.toHaveBeenCalled();
        expect(processes.started).toHaveLength(startedBefore);
      });
    });
  });

  it('should answer why a preview stopped while a retry read its manifests', async () => {
    await running();
    let read!: (fingerprint: string) => void;
    rs.spyOn(fingerprints, 'fingerprint').mockReturnValue(new Promise((resolve) => {
      read = resolve;
    }));

    const retrying = runs.start(request({ action: 'retry' }));
    await runs.stop(FOLDER, 'dev', 'changed');
    read('fp-changed');

    expect((await retrying).run).toEqual({ status: 'stopped', reason: 'changed' });
  });

  it('should start a preview of the folder and answer its state right after', async () => {
    const state = await runs.start(request());
    await settle();

    expect(state).toEqual({ folder: FOLDER, project: 'shop', mode: 'dev', run: { status: 'active', setup: [{ name: 'install', status: 'waiting' }], services: [{ name: 'web', web: true, dependsOn: [], phases: ['start'], status: 'waiting' }] } });
    expect(runs.state(FOLDER, 'shop', 'dev').run).toMatchObject({ status: 'active', setup: [{ name: 'install', status: 'running' }] });
    expect(processes.started.map(process => process.options.command)).toEqual(['pnpm install']);
  });

  it('should answer a folder that has no preview as not started', () => {
    expect(runs.state(TASK_FOLDER, 'shop', 'dev', { conversationId: 'web-1', taskId: 'T-1' })).toEqual({
      folder: TASK_FOLDER,
      project: 'shop',
      task: { conversationId: 'web-1', taskId: 'T-1' },
      mode: 'dev',
      run: { status: 'stopped', reason: 'not-started' },
    });
  });

  it('should tell its listeners each change of a preview, with its task', async () => {
    const task = { conversationId: 'web-1', taskId: 'T-1' };

    await running({ folder: TASK_FOLDER, task });

    expect(changes.at(-1)).toEqual({ folder: TASK_FOLDER, project: 'shop', task, mode: 'dev', run: { status: 'active', setup: [{ name: 'install', status: 'done' }], services: [{ name: 'web', web: true, dependsOn: [], phases: ['start'], status: 'running', proxyPort: 6200, revision: 0 }] } });
  });

  it('should keep one preview per folder and mode, and run the setup of a folder once for both modes', async () => {
    await runs.start(request());
    await runs.start(request({ mode: 'bundled' }));
    await runs.start(request());
    await settle();

    expect(processes.started.map(process => process.options.command)).toEqual(['pnpm install']);

    processes.started[0].exit(0);
    await settle();
    expect(processes.started.map(process => process.options.command).sort()).toEqual(['pnpm build', 'pnpm install', 'vite --port 5200']);
  });

  it('should retry and rebuild through the preview it has', async () => {
    bundles.entries.add(`${FOLDER}/dist`);
    await running({ mode: 'bundled' });
    processes.started.at(-1)!.exit(0);
    await settle();

    await runs.start(request({ mode: 'bundled', action: 'rebuild' }));
    await settle();
    processes.started.at(-1)!.exit(0);
    await settle();
    expect(runs.bundleDirectory(FOLDER, 'web')).toBe(`${FOLDER}/dist`);
    expect(runs.state(FOLDER, 'shop', 'bundled').run).toMatchObject({ services: [{ status: 'running', revision: 2 }] });

    await runs.start(request({ mode: 'bundled', action: 'retry' }));
    expect(processes.started.filter(process => process.options.command === 'pnpm build')).toHaveLength(2);
  });

  it('should give where a running service listens and a ticket for its proxy, which counts as use', async () => {
    await running();

    expect(runs.servicePort(FOLDER, 'web')).toBe(5200);
    expect(runs.issueProxyTicket(FOLDER, 'web', 'localhost')).toEqual({ proxyPort: 6200, ticket: 'ticket-6200-1' });
    expect(runs.issueProxyTicket(FOLDER, 'api', 'localhost')).toBeUndefined();
    expect(runs.servicePort(TASK_FOLDER, 'web')).toBeUndefined();
    expect(runs.bundleDirectory(FOLDER, 'web')).toBeUndefined();
  });

  it('should stop a preview nobody used for the idle timeout, and start the wait over on each use', async () => {
    await running();

    await rs.advanceTimersByTimeAsync(IDLE_MS - 1);
    runs.touch(FOLDER, 'dev');
    await rs.advanceTimersByTimeAsync(IDLE_MS - 1);
    expect(runs.state(FOLDER, 'shop', 'dev').run.status).toBe('active');

    await rs.advanceTimersByTimeAsync(1);
    await settle();

    expect(runs.state(FOLDER, 'shop', 'dev').run).toEqual({ status: 'stopped', reason: 'not-started' });
    expect(changes.at(-1)!.run).toEqual({ status: 'stopped', reason: 'idle' });
    expect(processes.started.every(process => process.stopped || process.options.command === 'pnpm install')).toBe(true);
  });

  it('should never stop as idle while the idle stop is off, and give a proxy session a day then', async () => {
    settings.set('PREVIEW_IDLE_TIMEOUT_MS', 0);
    await running();

    await rs.advanceTimersByTimeAsync(IDLE_MS * 100);

    expect(runs.state(FOLDER, 'shop', 'dev').run.status).toBe('active');
    expect(proxies.started[0].options.sessionTtlMs).toBe(86_400_000);
  });

  it('should give a proxy session as long as the idle timeout', async () => {
    await running();

    expect(proxies.started[0].options.sessionTtlMs).toBe(IDLE_MS);
  });

  it('should replace a preview whose recorded definition changed, once the old one has ended', async () => {
    await running();
    const old = processes.started.find(process => process.options.command === 'vite --port 5200')!;
    let ended: () => void = () => undefined;
    rs.spyOn(old, 'stop').mockReturnValue(new Promise<void>((resolve) => {
      ended = resolve;
    }));
    const changed = { setup: [], services: [{ ...WEB, command: 'vite --port {port} --open=false' }] };

    await runs.start(request({ preview: changed, preferredPorts: new Map([['web', 5200]]) }));
    await settle();

    expect(changes.some(state => state.run.status === 'stopped' && state.run.reason === 'changed')).toBe(true);
    expect(processes.started.filter(process => process.options.command.startsWith('vite'))).toHaveLength(1);
    ended();
    await settle();
    expect(processes.started.at(-1)!.options.command).toBe('vite --port 5200 --open=false');
  });

  it('should stop as idle a preview whose services all failed', async () => {
    network.listening.clear();
    await runs.start(request({ preview: { setup: [], services: [WEB] } }));
    await settle();
    processes.started[0].exit(1);
    await settle();

    await rs.advanceTimersByTimeAsync(IDLE_MS);

    expect(runs.state(FOLDER, 'shop', 'dev').run).toEqual({ status: 'stopped', reason: 'not-started' });
  });

  it('should stop a preview with a reason and end its processes', async () => {
    await running();

    const stopped = await runs.stop(FOLDER, 'dev', 'shutdown');

    expect(stopped).toEqual({ folder: FOLDER, project: 'shop', mode: 'dev', run: { status: 'stopped', reason: 'shutdown' } });
    expect(changes.at(-1)).toEqual(stopped);
    expect(processes.started.at(-1)!.stopped).toBe(true);
    expect(await runs.stop(FOLDER, 'dev', 'shutdown')).toBeUndefined();
  });

  it('should say nothing more about a preview that stopped while its processes end', async () => {
    await runs.start(request());
    await settle();
    await runs.stop(FOLDER, 'dev', 'idle');
    const heard = changes.length;

    processes.started[0].exit(0);
    await settle();

    expect(changes).toHaveLength(heard);
  });

  it('should stop every preview of a project as changed when its preview is recorded again', async () => {
    await runs.start(request());
    await runs.start(request({ folder: TASK_FOLDER, task: { conversationId: 'web-1', taskId: 'T-1' } }));
    await runs.start(request({ folder: '/workspaces/blog', project: 'blog' }));

    await runs.stopProject('shop');

    expect(changes.filter(state => state.run.status === 'stopped').map(state => [state.folder, state.run])).toEqual([
      [FOLDER, { status: 'stopped', reason: 'changed' }],
      [TASK_FOLDER, { status: 'stopped', reason: 'changed' }],
    ]);
    expect(runs.state('/workspaces/blog', 'blog', 'dev').run.status).toBe('active');
  });

  it('should stop every preview and start none once the server shuts down', async () => {
    await runs.start(request());

    await runs.onModuleDestroy();

    expect(runs.isClosing).toBe(true);
    expect(changes.at(-1)!.run).toEqual({ status: 'stopped', reason: 'shutdown' });
    expect((await runs.start(request())).run).toEqual({ status: 'stopped', reason: 'shutdown' });
  });

  describe('output', () => {
    const INSTALL = { kind: 'setup', step: 'install' } as const;

    it('should give a reader what a source holds, then what it adds, until it stops reading', async () => {
      const heard: PreviewOutputChange[] = [];
      const unwatch = outputs.watch(FOLDER, 'dev', INSTALL, change => heard.push(change));
      await runs.start(request());
      await settle();

      const install = processes.started[0];
      install.print('resolving\n');
      install.print('added 3 packages\n');
      expect(outputs.snapshot(FOLDER, 'dev', INSTALL)).toEqual({ kind: 'reset', lines: ['resolving', 'added 3 packages'], cut: false });
      unwatch();
      unwatch();
      install.print('done\n');

      expect(heard).toEqual([
        { kind: 'reset', lines: [], cut: false },
        { kind: 'reset', lines: [], cut: false },
        { kind: 'reset', lines: [], cut: false },
        { kind: 'append', lines: ['resolving'] },
        { kind: 'append', lines: ['added 3 packages'] },
      ]);
    });

    it('should start a reader over when the preview runs again, and when a service starts again', async () => {
      await running();
      const source = { kind: 'service', service: 'web', phase: 'start' } as const;
      processes.started.at(-1)!.print('ready\n');
      const heard: PreviewOutputChange[] = [];
      outputs.watch(FOLDER, 'dev', source, change => heard.push(change));

      processes.started.at(-1)!.exit(1);
      await settle();
      await runs.start(request({ action: 'retry' }));
      await settle();
      await runs.stop(FOLDER, 'dev', 'idle');
      await runs.start(request());
      await settle();

      expect(heard[0]).toEqual({ kind: 'reset', lines: ['ready'], cut: false });
      expect(heard.slice(1).every(change => change.kind === 'reset' && change.lines.length === 0)).toBe(true);
      expect(heard.length).toBeGreaterThan(2);
    });

    it('should let a reader of one mode hear the setup it shares with the other', async () => {
      const heard: PreviewOutputChange[] = [];
      await runs.start(request());
      await runs.start(request({ mode: 'bundled' }));
      await settle();
      outputs.watch(FOLDER, 'bundled', INSTALL, change => heard.push(change));

      processes.started.find(process => process.options.command === 'pnpm install')!.print('shared\n');

      expect(heard.at(-1)).toEqual({ kind: 'append', lines: ['shared'] });
    });

    it('should read a source no run has as empty, nor the output of a run that stopped', async () => {
      expect(outputs.snapshot(FOLDER, 'dev', { kind: 'service', service: 'web', phase: 'prepare' })).toEqual({ kind: 'reset', lines: [], cut: false });
      await runs.start(request());
      await settle();
      processes.started[0].print('resolving\n');
      const heard: PreviewOutputChange[] = [];
      outputs.watch(FOLDER, 'dev', INSTALL, change => heard.push(change));

      const stopping = runs.stop(FOLDER, 'dev', 'idle');
      processes.started[0].print('late\n');
      await stopping;

      expect(heard).toEqual([{ kind: 'reset', lines: ['resolving'], cut: false }]);
      expect(outputs.snapshot(FOLDER, 'dev', INSTALL)).toEqual({ kind: 'reset', lines: [], cut: false });
    });
  });

  describe('a run that replaces another', () => {
    it('should start again after a run that failed to end, and log why', async () => {
      const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      await running();
      rs.spyOn(processes.started.find(process => process.options.command === 'vite --port 5200')!, 'stop').mockRejectedValue(new Error('kill EPERM'));

      await runs.stop(FOLDER, 'dev', 'idle');
      await running();

      expect(error).toHaveBeenCalledWith('preview_stop_failed: shop: kill EPERM');
      expect(processes.started.filter(process => process.options.command.startsWith('vite'))).toHaveLength(2);
    });

    it('should wait on shutdown for the runs that were already ending', async () => {
      await running();
      let ended: () => void = () => undefined;
      rs.spyOn(processes.started.find(process => process.options.command === 'vite --port 5200')!, 'stop').mockReturnValue(new Promise<void>((resolve) => {
        ended = resolve;
      }));
      void runs.stop(FOLDER, 'dev', 'idle');
      let destroyed = false;

      const destroying = runs.onModuleDestroy().then(() => {
        destroyed = true;
      });
      await settle();
      expect(destroyed).toBe(false);

      ended();
      await destroying;
      expect(destroyed).toBe(true);
    });

    function slowStop() {
      const web = processes.started.find(process => process.options.command === 'vite --port 5200' && !process.stopped)!;
      let ended: () => void = () => undefined;
      rs.spyOn(web, 'stop').mockReturnValue(new Promise<void>((resolve) => {
        ended = resolve;
      }));
      return () => ended();
    }

    it('should wait for every run that ended before it, a run stopped while it waited included', async () => {
      await running();
      const end = slowStop();
      void runs.stop(FOLDER, 'dev', 'idle');
      await runs.start(request());
      const stopping = runs.stop(FOLDER, 'dev', 'changed');
      const before = processes.started.length;

      await runs.start(request());
      await settle();
      expect(processes.started).toHaveLength(before);

      end();
      await stopping;
      await settle();
      expect(processes.started.length).toBeGreaterThan(before);
    });

    it('should stop the runs of both modes of the folder when the recorded preview changed', async () => {
      await runs.start(request());
      await runs.start(request({ mode: 'bundled' }));
      const changed = { ...PREVIEW, setup: [{ name: 'install', command: 'pnpm install --frozen-lockfile', directory: null }] };

      await runs.start(request({ preview: changed }));

      expect(changes.filter(state => state.run.status === 'stopped').map(state => [state.mode, state.run])).toEqual([
        ['dev', { status: 'stopped', reason: 'changed' }],
        ['bundled', { status: 'stopped', reason: 'changed' }],
      ]);
    });

    it('should show the step of a setup it shares with the other mode', async () => {
      const twoSteps = { ...PREVIEW, setup: [...PREVIEW.setup, { name: 'generate', command: 'pnpm generate', directory: null }] };
      await runs.start(request({ preview: twoSteps }));
      await runs.start(request({ mode: 'bundled', preview: twoSteps }));
      await settle();

      processes.started.find(process => process.options.command === 'pnpm install')!.exit(0);
      await settle();

      const progress = { setup: [{ name: 'install', status: 'done' }, { name: 'generate', status: 'running' }] };
      expect(runs.state(FOLDER, 'shop', 'bundled').run).toMatchObject(progress);
      expect(runs.state(FOLDER, 'shop', 'dev').run).toMatchObject(progress);
    });
  });

  describe('duringRelease', () => {
    it('should wait for the end of a run of the folder that stopped before the release', async () => {
      await running({ folder: TASK_FOLDER });
      const web = processes.started.find(process => process.options.command === 'vite --port 5200')!;
      let ended: () => void = () => undefined;
      rs.spyOn(web, 'stop').mockReturnValue(new Promise<void>((resolve) => {
        ended = resolve;
      }));
      void runs.stop(TASK_FOLDER, 'dev', 'idle');
      const work = rs.fn(async () => ({ released: true }));

      const releasing = runs.duringRelease(TASK_FOLDER, work);
      await settle();
      expect(work).not.toHaveBeenCalled();

      ended();
      await releasing;
      expect(work).toHaveBeenCalled();
    });

    it('should stop the previews of the folder, refuse new ones while the work runs, and report them released', async () => {
      await runs.start(request({ folder: TASK_FOLDER }));
      await runs.start(request({ folder: TASK_FOLDER, mode: 'bundled' }));
      let during: PreviewState | undefined;

      const result = await runs.duringRelease(TASK_FOLDER, async () => {
        expect(runs.isReleasing(TASK_FOLDER)).toBe(true);
        during = await runs.start(request({ folder: TASK_FOLDER }));
        return { released: true };
      });

      expect(result).toEqual({ released: true });
      expect(during!.run).toEqual({ status: 'stopped', reason: 'released' });
      expect(runs.isReleasing(TASK_FOLDER)).toBe(false);
      expect(changes.slice(-2).map(state => [state.mode, state.run])).toEqual([
        ['dev', { status: 'stopped', reason: 'released' }],
        ['bundled', { status: 'stopped', reason: 'released' }],
      ]);
    });

    it('should report the previews idle when the folder stays or the work fails, and count nested releases', async () => {
      await runs.start(request({ folder: TASK_FOLDER }));

      await expect(runs.duringRelease(TASK_FOLDER, async () => {
        await runs.duringRelease(TASK_FOLDER, async () => ({ released: false }));
        expect(runs.isReleasing(TASK_FOLDER)).toBe(true);
        throw new Error('git failed');
      })).rejects.toThrow('git failed');

      expect(runs.isReleasing(TASK_FOLDER)).toBe(false);
      expect(changes.at(-1)!.run).toEqual({ status: 'stopped', reason: 'idle' });
    });
  });

  it('should log a failure and a listener that throws, and keep telling the others', async () => {
    const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const heard: PreviewState[] = [];
    runs.onChange(() => {
      throw new Error('socket closed');
    });
    const unsubscribe = runs.onChange(state => heard.push(state));

    await runs.start(request());
    await settle();
    processes.started[0].exit(1);
    await settle();
    unsubscribe();
    await runs.stop(FOLDER, 'dev', 'idle');

    expect(warn).toHaveBeenCalledWith('[Preview Failed] shop install: The setup step "install" stopped with exit code 1');
    expect(error).toHaveBeenCalledWith('preview_listener_failed: socket closed');
    expect(heard.at(-1)!.run).toMatchObject({ setup: [{ name: 'install', status: 'failed' }] });
  });
});
