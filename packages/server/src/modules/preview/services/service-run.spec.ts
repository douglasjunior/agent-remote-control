import { previewService } from '../../projects/testing/project-preview.fixture.js';
import { StubPreviewProcess } from '../testing/stub-preview-ports.js';
import { StubPreviewProxy } from '../testing/stub-preview-proxy.js';

import type { OutputLogEvent } from './output-log.js';
import { OutputMasker } from './output-masker.js';
import { ServiceRun } from './service-run.js';


describe('ServiceRun', () => {
  const API = previewService({ name: 'api', command: 'pnpm dev --port {port}' });
  const STORE = previewService({ name: 'store', command: 'vite --port {port}', web: true, dependsOn: ['api'] });

  it('should wait with the identity of its service', () => {
    const run = new ServiceRun(STORE, ['start'], [], () => undefined, new OutputMasker());

    expect(run.state).toEqual({ name: 'store', web: true, dependsOn: ['api'], phases: ['start'], status: 'waiting' });
  });

  it('should forward the output of each phase with its phase', () => {
    const events: [string, OutputLogEvent][] = [];
    const run = new ServiceRun(API, ['prepare', 'start'], [], (phase, event) => events.push([phase, event]), new OutputMasker());

    run.logs.prepare.append('installing\n');

    expect(events.map(([phase]) => phase)).toEqual(['prepare']);
  });

  it('should tell whoever waited for an earlier start that it did not get ready, and give a new promise', async () => {
    const run = new ServiceRun(API, ['start'], [], () => undefined, new OutputMasker());
    const first = run.restart();
    const earlier = run.ready;

    const second = run.restart();
    run.settle(true);

    expect(second).toBe(first + 1);
    expect(await earlier).toBe(false);
    expect(await run.ready).toBe(true);
  });

  it('should forget the variables its earlier start passed when it starts again', () => {
    const run = new ServiceRun(API, ['start'], [], () => undefined, new OutputMasker());
    run.passedVariables = { STRIPE_KEY: 'sk_test' };

    run.restart();

    expect(run.passedVariables).toBeUndefined();
  });

  it('should end its process and proxy', async () => {
    const run = new ServiceRun(API, ['start'], [], () => undefined, new OutputMasker());
    const process = new StubPreviewProcess({ folder: '/f', directory: '/f', command: 'x', port: null, variables: {} });
    const proxy = new StubPreviewProxy(6200, { targetPort: 5200, host: '127.0.0.1', sessionTtlMs: 1_000, onActivity: () => undefined });
    run.process = process;
    run.proxy = proxy;

    await run.end();

    expect(process.stopped).toBe(true);
    expect(proxy.closed).toBe(true);
    expect(run.process).toBeUndefined();
    expect(run.proxy).toBeUndefined();
  });

  it('should list the ports of the dependencies that have one', () => {
    const api = new ServiceRun(API, ['start'], [], () => undefined, new OutputMasker());
    const db = new ServiceRun(previewService({ name: 'db', command: 'docker compose up' }), ['start'], [], () => undefined, new OutputMasker());
    api.port = 5201;
    const run = new ServiceRun(STORE, ['start'], [api, db], () => undefined, new OutputMasker());

    expect(run.dependencyPorts()).toEqual({ api: 5201 });
  });
});
