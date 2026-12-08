import { ManualTimers } from '../server/testing/fake-server-process.js';

import { AppUpdateDelivery } from './app-update.port.js';
import { AppUpdateWorkflow, UpdateState } from './app-update.workflow.js';
import { FakeAppUpdate } from './testing/fake-app-update.js';


function create(options: { delivery?: AppUpdateDelivery; offReason?: string; mustMove?: boolean; prepareError?: Error; declineRestart?: boolean; runningTurns?: number } = {}) {
  const port = new FakeAppUpdate(options.delivery, options.offReason);
  const timers = new ManualTimers();
  const log: string[] = [];
  const calls: string[] = [];
  const workflow = new AppUpdateWorkflow({
    port,
    timers,
    log: text => log.push(text),
    runningTurns: () => options.runningTurns ?? 1,
    confirmRestart: async (version, runningTurns) => {
      calls.push(`confirm ${version} (${runningTurns})`);
      return !options.declineRestart;
    },
    prepareInstall: async () => {
      calls.push('prepare');
      if (options.prepareError) {
        throw options.prepareError;
      }
    },
    recoverFromFailedInstall: () => calls.push('recover'),
    openReleasePage: () => calls.push('release page'),
    mustMoveToApplications: () => options.mustMove ?? false,
    moveToApplications: () => calls.push('move'),
  });
  const states: UpdateState[] = [];
  workflow.subscribe(state => states.push(state));
  return { port, timers, log, calls, workflow, states };
}

async function settle(workflow: AppUpdateWorkflow) {
  await rs.waitFor(() => expect(workflow.state.kind).not.toBe('checking'));
}

describe('AppUpdateWorkflow', () => {
  it('should check at launch and again after every interval', async () => {
    const { port, timers, workflow } = create();

    workflow.start();
    await rs.waitFor(() => expect(timers.delays).toEqual([4 * 60 * 60 * 1000]));
    timers.fire();
    await rs.waitFor(() => expect(timers.delays).toEqual([4 * 60 * 60 * 1000]));

    expect(port.calls).toEqual(['check', 'check']);
  });

  it('should do nothing when the installation does not update', async () => {
    const { port, timers, log, workflow } = create({ delivery: 'none', offReason: 'the app runs from source' });

    workflow.start();
    await workflow.check();

    expect(log).toEqual(['Updates are off: the app runs from source']);
    expect(port.calls).toEqual([]);
    expect(timers.pending.size).toBe(0);
  });

  it('should return to idle when there is nothing newer', async () => {
    const { workflow, states } = create();

    workflow.start();
    await settle(workflow);

    expect(states.map(state => state.kind)).toEqual(['checking', 'idle']);
  });

  it('should log a check that finds nothing', async () => {
    const { log, workflow } = create();

    workflow.start();
    await settle(workflow);

    expect(log).toEqual(['Checking for updates', 'No update available']);
  });

  it('should log the version a check finds and its download', async () => {
    const { port, log, workflow } = create();
    port.found = '1.2.0';
    workflow.start();
    await settle(workflow);

    port.emit({ kind: 'downloaded', version: '1.2.0' });

    expect(log).toEqual(['Checking for updates', 'Update 1.2.0 found, downloading', 'Update 1.2.0 downloaded']);
  });

  it('should download a newer version by itself and then offer the restart', async () => {
    const { port, workflow } = create();
    workflow.start();
    await settle(workflow);

    port.emit({ kind: 'available', version: '1.2.0' });
    await rs.waitFor(() => expect(port.calls).toContain('download'));
    port.emit({ kind: 'downloaded', version: '1.2.0' });

    expect(workflow.state).toEqual({ kind: 'ready', version: '1.2.0', action: 'restart' });
  });

  it('should keep the version it found while the check is still running', async () => {
    const { port, workflow } = create();
    workflow.start();
    port.emit({ kind: 'available', version: '1.2.0' });
    await settle(workflow);

    expect(workflow.state).toEqual({ kind: 'downloading', version: '1.2.0' });
  });

  it('should log a failed check and stay idle', async () => {
    const { port, log, workflow } = create();
    port.checkError = new Error('offline');

    workflow.start();
    await settle(workflow);

    expect(log).toEqual(['Checking for updates', 'Update check failed: offline']);
    expect(workflow.state.kind).toBe('idle');
  });

  it('should log a failed download and check again at the next interval', async () => {
    const { port, log, workflow } = create();
    port.downloadError = new Error('disk full');
    port.found = '1.2.0';
    workflow.start();
    await rs.waitFor(() => expect(log).toContain('Update download failed: disk full'));

    expect(workflow.state.kind).toBe('idle');
    expect(log).toEqual(['Checking for updates', 'Update 1.2.0 found, downloading', 'Update download failed: disk full']);
  });

  it('should log the errors the updater reports', async () => {
    const { port, log, workflow } = create();
    workflow.start();
    await settle(workflow);

    port.emit({ kind: 'error', message: 'bad signature' });

    expect(log).toEqual(['Checking for updates', 'No update available', 'Update error: bad signature']);
  });

  it('should log a missing release feed as one short line, without the stack', async () => {
    const { port, log, workflow } = create();
    const message = 'Cannot find latest-mac.yml in the latest release artifacts (https://example.test/x): HttpError: 404\n    at stack';
    port.checkError = new Error(message);
    workflow.start();
    port.emit({ kind: 'error', message });
    await settle(workflow);

    expect(log).toEqual(['Checking for updates', 'Update error: no release feed yet (latest-mac.yml answered 404)']);
  });

  it('should log a missing app-update.yml once, as one line', async () => {
    const { port, log, workflow } = create();
    const message = 'ENOENT: no such file or directory, open \'/x/Resources/app-update.yml\'\n    at stack';
    port.checkError = new Error(message);
    workflow.start();
    port.emit({ kind: 'error', message });
    await settle(workflow);

    expect(log).toEqual(['Checking for updates', 'Updates are off: this build has no app-update.yml (a development or unpacked build).']);
  });

  it('should keep only the first line of a failure', async () => {
    const { port, log, workflow } = create();
    port.checkError = new Error('first line\nsecond line');

    workflow.start();
    await settle(workflow);

    expect(log).toEqual(['Checking for updates', 'Update check failed: first line']);
  });

  it('should log what is not an Error', async () => {
    const { port, log, workflow } = create();
    port.checkError = 'text' as unknown as Error;

    workflow.start();
    await settle(workflow);

    expect(log).toEqual(['Checking for updates', 'Update check failed: text']);
  });

  it('should not check again while an update waits for the person', async () => {
    const { port, workflow } = create();
    workflow.start();
    await settle(workflow);
    port.emit({ kind: 'downloaded', version: '1.2.0' });
    port.calls.length = 0;

    await workflow.check();

    expect(port.calls).toEqual([]);
  });

  it('should never install by itself', async () => {
    const { port, calls, workflow } = create();
    workflow.start();
    await settle(workflow);

    port.emit({ kind: 'available', version: '1.2.0' });
    port.emit({ kind: 'downloaded', version: '1.2.0' });

    expect(port.calls).not.toContain('install');
    expect(calls).toEqual([]);
  });

  it('should prepare the app and then install when the person chooses to restart', async () => {
    const { port, calls, workflow } = create();
    workflow.start();
    await settle(workflow);
    port.emit({ kind: 'downloaded', version: '1.2.0' });

    await workflow.install();

    expect(calls).toEqual(['confirm 1.2.0 (1)', 'prepare']);
    expect(port.calls.at(-1)).toBe('install');
  });

  it('should ask once while the confirmation is open', async () => {
    const { port, calls, workflow } = create();
    workflow.start();
    await settle(workflow);
    port.emit({ kind: 'downloaded', version: '1.2.0' });

    await Promise.all([workflow.install(), workflow.install()]);

    expect(calls).toEqual(['confirm 1.2.0 (1)', 'prepare']);
  });

  it('should restart without asking when no turn is running', async () => {
    const { port, calls, workflow } = create({ runningTurns: 0 });
    workflow.start();
    await settle(workflow);
    port.emit({ kind: 'downloaded', version: '1.2.0' });

    await Promise.all([workflow.install(), workflow.install()]);

    expect(calls).toEqual(['prepare']);
    expect(port.calls.filter(call => call === 'install')).toHaveLength(1);
  });

  it('should tell the person how many turns the restart ends', async () => {
    const { port, calls, workflow } = create({ runningTurns: 3 });
    workflow.start();
    await settle(workflow);
    port.emit({ kind: 'downloaded', version: '1.2.0' });

    await workflow.install();

    expect(calls).toEqual(['confirm 1.2.0 (3)', 'prepare']);
  });

  it('should keep the app running when the person does not confirm the restart', async () => {
    const { port, calls, workflow } = create({ declineRestart: true });
    workflow.start();
    await settle(workflow);
    port.emit({ kind: 'downloaded', version: '1.2.0' });

    await workflow.install();

    expect(calls).toEqual(['confirm 1.2.0 (1)']);
    expect(port.calls).not.toContain('install');
    expect(workflow.state).toEqual({ kind: 'ready', version: '1.2.0', action: 'restart' });
  });

  it('should install nothing before a version is ready', async () => {
    const { port, calls, workflow } = create();

    await workflow.install();

    expect(port.calls).toEqual([]);
    expect(calls).toEqual([]);
  });

  it('should recover and point to the release page when the install fails', async () => {
    const { port, calls, log, workflow } = create();
    port.installError = new Error('no permission');
    port.found = '1.2.0';
    workflow.start();
    await settle(workflow);
    port.emit({ kind: 'downloaded', version: '1.2.0' });

    await workflow.install();

    expect(calls).toEqual(['confirm 1.2.0 (1)', 'prepare', 'recover', 'release page']);
    expect(log).toEqual(['Checking for updates', 'Update 1.2.0 found, downloading', 'Update 1.2.0 downloaded', 'Restarting to install update 1.2.0', 'Update install failed: no permission']);
  });

  it('should recover when the preparation fails', async () => {
    const { port, calls, workflow } = create({ prepareError: new Error('stuck') });
    workflow.start();
    await settle(workflow);
    port.emit({ kind: 'downloaded', version: '1.2.0' });

    await workflow.install();

    expect(calls).toEqual(['confirm 1.2.0 (1)', 'prepare', 'recover', 'release page']);
    expect(port.calls).not.toContain('install');
  });

  it('should offer to move the app to Applications when it runs elsewhere on macOS', async () => {
    const { port, calls, workflow } = create({ mustMove: true });
    workflow.start();
    await settle(workflow);
    port.emit({ kind: 'downloaded', version: '1.2.0' });

    expect(workflow.state).toEqual({ kind: 'ready', version: '1.2.0', action: 'move' });
    await workflow.install();

    expect(calls).toEqual(['move']);
    expect(port.calls).not.toContain('install');
  });

  it('should offer the Store at once for a version the Microsoft Store installs', async () => {
    const { port, workflow } = create({ delivery: 'store' });
    workflow.start();
    await settle(workflow);

    port.emit({ kind: 'available', version: '1.2.0' });

    expect(workflow.state).toEqual({ kind: 'ready', version: '1.2.0', action: 'store' });
    expect(port.calls).not.toContain('download');
  });

  it('should open the Store without asking or stopping anything, since nothing restarts', async () => {
    const { port, calls, workflow } = create({ delivery: 'store', runningTurns: 2 });
    workflow.start();
    port.emit({ kind: 'available', version: '1.2.0' });
    await settle(workflow);

    await workflow.install();

    expect(port.calls).toEqual(['check', 'install']);
    expect(calls).toEqual([]);
    expect(workflow.state).toEqual({ kind: 'ready', version: '1.2.0', action: 'store' });
  });

  it('should log a Store that does not open', async () => {
    const { port, calls, log, workflow } = create({ delivery: 'store' });
    port.installError = new Error('no handler');
    workflow.start();
    port.emit({ kind: 'available', version: '1.2.0' });
    await settle(workflow);

    await workflow.install();

    expect(log).toEqual(['Checking for updates', 'Update 1.2.0 available in the Microsoft Store', 'Opening the Microsoft Store failed: no handler']);
    expect(calls).toEqual([]);
  });
});
