import type { CodedText } from '@agent-remote-control/protocol/message-text';
import type { MessageCode } from '@agent-remote-control/protocol/server-message';

import { previewService } from '../../projects/testing/project-preview.fixture.js';
import { StubPreviewBundlePort, StubPreviewProcessPort } from '../testing/stub-preview-ports.js';

import { buildBundle } from './bundle-build.js';
import { OutputMasker } from './output-masker.js';
import { ServiceRun } from './service-run.js';


const FOLDER = '/workspaces/shop';

describe('buildBundle', () => {
  let processes: StubPreviewProcessPort;
  let bundles: StubPreviewBundlePort;
  let calls: string[];
  let failures: CodedText<MessageCode>[];
  let stopped: boolean;

  beforeEach(() => {
    processes = new StubPreviewProcessPort();
    bundles = new StubPreviewBundlePort();
    calls = [];
    failures = [];
    stopped = false;
  });

  function build(run: ServiceRun, variables: Readonly<Record<string, string>> = {}): Promise<void> {
    return buildBundle(run, 'pnpm build', {
      processes,
      bundles,
      folder: FOLDER,
      variables,
      stopped: () => stopped,
      building: () => calls.push('building'),
      built: revision => calls.push(`built ${revision}`),
      failed: failure => failures.push(failure),
    });
  }

  function runOf(outputDir: string | null = null): ServiceRun {
    return new ServiceRun(previewService({ name: 'web', command: 'vite --port {port}', directory: 'apps/web', web: true, outputDir }), ['build'], [], () => undefined, new OutputMasker());
  }

  it('should build in the directory of the service and report the first revision once the page exists', async () => {
    bundles.entries.add(`${FOLDER}/apps/web/dist`);
    const run = runOf();

    const building = build(run);
    processes.started[0].exit(0);
    await building;

    expect(processes.started[0].options).toMatchObject({ directory: `${FOLDER}/apps/web`, command: 'pnpm build' });
    expect(run.bundleDirectory).toBe(`${FOLDER}/apps/web/dist`);
    expect(calls).toEqual(['building', 'built 1']);
  });

  it('should run the build with the variables of the service', async () => {
    const building = build(runOf(), { VITE_RECAPTCHA_SITE_KEY: 'site' });
    processes.started[0].exit(1);
    await building;

    expect(processes.started[0].options.variables).toEqual({ VITE_RECAPTCHA_SITE_KEY: 'site' });
  });

  it('should count one more revision on a service that runs', async () => {
    bundles.entries.add(`${FOLDER}/apps/web/out`);
    const run = runOf('out');
    run.state = { ...run.identity, status: 'running', revision: 4 };

    const building = build(run);
    processes.started[0].exit(0);
    await building;

    expect(calls).toEqual(['building', 'built 5']);
  });

  it('should fail a build that ends with a code or writes no page', async () => {
    const run = runOf();
    const first = build(run);
    processes.started[0].exit(3);
    await first;
    const second = build(run);
    processes.started[1].exit(0);
    await second;

    expect(failures.map(failure => failure.code)).toEqual(['preview.buildStoppedWithCode', 'preview.buildWroteNoIndex']);
  });

  it('should report nothing when the start is over', async () => {
    const run = runOf();
    const building = build(run);
    stopped = true;
    processes.started[0].exit(0);
    await building;

    expect(failures).toEqual([]);
    expect(calls).toEqual(['building']);
  });
});
