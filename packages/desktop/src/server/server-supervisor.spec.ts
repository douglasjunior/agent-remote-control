import { ServerSupervisor, SupervisorEvent } from './server-supervisor.js';
import { FakeServerLauncher, ManualTimers } from './testing/fake-server-process.js';


const READY = { type: 'ready', port: 4317, token: 'tok' };

function create(options: { exitsOnShutdown?: boolean; killsAfterExit?: boolean; killGate?: Promise<void> } = {}) {
  const launcher = new FakeServerLauncher();
  launcher.exitsOnShutdown = options.exitsOnShutdown ?? true;
  const timers = new ManualTimers();
  const written: string[] = [];
  const hidden: string[] = [];
  const killed: number[] = [];
  let port = 4317;
  const supervisor = new ServerSupervisor({
    launcher,
    launch: () => ({ entry: '/main.js', nodePath: '/node', env: { PORT: String(port) } }),
    output: { write: (source, chunk) => written.push(`${source}:${chunk}`), hide: secret => hidden.push(secret) },
    killTree: async (pid) => {
      killed.push(pid);
      await options.killGate;
    },
    timers,
    killsAfterExit: options.killsAfterExit,
  });
  const events: SupervisorEvent[] = [];
  supervisor.subscribe(event => events.push(event));
  const setPort = (value: number) => {
    port = value;
  };
  return { launcher, timers, supervisor, events, written, hidden, killed, setPort };
}

describe('ServerSupervisor', () => {
  it('should start the server once with the current launch and send its output to the sink', () => {
    const { launcher, supervisor, written } = create();

    supervisor.start();
    supervisor.start();
    launcher.current.print('stdout', 'hello\n');

    expect(launcher.launches).toHaveLength(1);
    expect(launcher.launches[0].env.PORT).toBe('4317');
    expect(written).toEqual(['stdout:hello\n']);
  });

  it('should hide the token from the output and tell the app the server is ready', () => {
    const { launcher, supervisor, events, hidden } = create();
    supervisor.start();

    launcher.current.receive(READY);

    expect(hidden).toEqual(['tok']);
    expect(events).toEqual([READY]);
  });

  it('should pass a notification on to the app', () => {
    const message = { type: 'notify', kind: 'question', title: 'Question', body: 'Pick one', conversationId: 'c1' };
    const { launcher, supervisor, events } = create();
    supervisor.start();

    launcher.current.receive(message);

    expect(events).toEqual([message]);
  });

  it('should keep the running turns the server reports, without telling the subscribers', () => {
    const { launcher, supervisor, events } = create();
    expect(supervisor.runningTurns).toBe(0);
    supervisor.start();

    launcher.current.receive({ type: 'activity', runningTurns: 2 });

    expect(supervisor.runningTurns).toBe(2);
    expect(events).toEqual([]);
  });

  it('should forget the running turns once the server is stopped to start again', async () => {
    const { launcher, supervisor } = create();
    supervisor.start();
    launcher.current.receive({ type: 'activity', runningTurns: 2 });

    await supervisor.restart();

    expect(supervisor.runningTurns).toBe(0);
  });

  it('should forget the running turns of a server that crashed', () => {
    const { launcher, supervisor } = create();
    supervisor.start();
    launcher.current.receive({ type: 'activity', runningTurns: 1 });

    launcher.current.exit(1);

    expect(supervisor.runningTurns).toBe(0);
  });

  it('should drop a message that does not parse', () => {
    const { launcher, supervisor, events } = create();
    supervisor.start();

    launcher.current.receive({ type: 'nope' });
    launcher.current.receive('text');

    expect(events).toEqual([]);
  });

  it('should restart the server with the new configuration when it asks to restart', async () => {
    const { launcher, supervisor, killed, setPort, events } = create();
    supervisor.start();
    const first = launcher.current;
    setPort(4400);

    first.receive({ type: 'restart' });
    await rs.waitFor(() => expect(launcher.processes).toHaveLength(2));

    expect(events).toEqual([{ type: 'stopping' }]);
    expect(first.sent).toEqual([{ type: 'shutdown' }]);
    expect(killed).toContain(first.pid);
    expect(launcher.launches.map(launch => launch.env.PORT)).toEqual(['4317', '4400']);
  });

  it('should ignore messages of a server that is stopping or already replaced', async () => {
    const { launcher, supervisor, events } = create({ exitsOnShutdown: false });
    supervisor.start();
    const first = launcher.current;
    const stopped = supervisor.restart();

    first.receive(READY);
    first.exit(0);
    await stopped;
    first.receive({ type: 'restart' });
    first.exit(1);

    expect(events).toEqual([{ type: 'stopping' }]);
  });

  it('should announce a restart once, and only when a server runs', async () => {
    const { launcher, supervisor, events } = create();

    await supervisor.restart();
    expect(events).toEqual([]);

    const first = launcher.current;
    await Promise.all([supervisor.restart(), supervisor.restart()]);

    expect(first.sent).toEqual([{ type: 'shutdown' }]);
    expect(events).toEqual([{ type: 'stopping' }]);
  });

  it('should restart after a crash with a growing wait and give up after the third', () => {
    const { launcher, timers, supervisor, events } = create();
    supervisor.start();

    launcher.current.exit(1);
    expect(timers.delays).toEqual([1_000]);
    timers.fire();
    launcher.current.exit(1);
    expect(timers.delays).toEqual([5_000]);
    timers.fire();
    launcher.current.exit(null);
    expect(timers.delays).toEqual([30_000]);
    timers.fire();
    launcher.current.exit(1);

    expect(launcher.processes).toHaveLength(4);
    expect(timers.pending.size).toBe(0);
    expect(events).toEqual([{ type: 'down' }, { type: 'down' }, { type: 'down' }, { type: 'failed' }]);
  });

  it('should kill what a crashed server left behind', () => {
    const { launcher, supervisor, killed } = create();
    supervisor.start();

    launcher.current.exit(1);

    expect(killed).toEqual([100]);
  });

  it('should count the failures again once the server stayed up for a minute after ready', () => {
    const { launcher, timers, supervisor } = create();
    supervisor.start();
    launcher.current.exit(1);
    timers.fire();
    launcher.current.exit(1);
    timers.fire();

    launcher.current.receive(READY);
    expect(timers.delays).toEqual([60_000]);
    timers.fire();
    launcher.current.exit(1);

    expect(timers.delays).toEqual([1_000]);
  });

  it('should keep counting the failures of a server that crashes soon after ready', () => {
    const { launcher, timers, supervisor, events } = create();
    supervisor.start();

    for (let crash = 0; crash < 3; crash++) {
      launcher.current.receive(READY);
      launcher.current.exit(1);
      expect(timers.pending.size).toBe(1);
      timers.fire();
    }
    launcher.current.receive(READY);
    launcher.current.exit(1);

    expect(events.at(-1)).toEqual({ type: 'failed' });
  });

  it('should not count the failures again after a stop that comes before the minute ends', async () => {
    const { launcher, timers, supervisor } = create();
    supervisor.start();
    launcher.current.receive(READY);

    await supervisor.restart();

    expect(timers.pending.size).toBe(0);
  });

  it('should leave the tree of a server that exited alone when the platform cannot reach it', async () => {
    const { launcher, timers, supervisor, killed } = create({ killsAfterExit: false });
    supervisor.start();
    launcher.current.exit(1);
    timers.fire();

    await supervisor.close();

    expect(killed).toEqual([]);
  });

  it('should end the tree of a server that missed the deadline even when the platform cannot reach it after exit', async () => {
    const { launcher, timers, supervisor, killed } = create({ exitsOnShutdown: false, killsAfterExit: false });
    supervisor.start();

    const closing = supervisor.close();
    timers.fire();
    await closing;

    expect(killed).toEqual([100]);
    expect(launcher.current.pid).toBe(100);
  });

  it('should start again on retry after giving up', () => {
    const { launcher, timers, supervisor } = create();
    supervisor.start();
    for (let crash = 0; crash < 3; crash++) {
      launcher.current.exit(1);
      timers.fire();
    }
    launcher.current.exit(1);
    expect(launcher.processes).toHaveLength(4);

    supervisor.retry();

    expect(launcher.processes).toHaveLength(5);
    launcher.current.exit(1);
    expect(timers.delays).toEqual([1_000]);
  });

  it('should not start a second server while a restart is waiting', () => {
    const { launcher, timers, supervisor } = create();
    supervisor.start();
    launcher.current.exit(1);

    supervisor.start();

    expect(launcher.processes).toHaveLength(1);
    expect(timers.pending.size).toBe(1);
  });

  it('should drop the wait for a restart when the server is stopped for good', async () => {
    const { launcher, timers, supervisor } = create();
    supervisor.start();
    launcher.current.exit(1);

    await supervisor.close();
    supervisor.start();

    expect(timers.pending.size).toBe(0);
    expect(launcher.processes).toHaveLength(1);
  });

  it('should announce the close, send shutdown, wait for the exit and end the tree', async () => {
    const { launcher, timers, supervisor, killed, events } = create();
    supervisor.start();

    await supervisor.close();

    expect(events).toEqual([{ type: 'closing' }]);
    expect(launcher.current.sent).toEqual([{ type: 'shutdown' }]);
    expect(killed).toEqual([100]);
    expect(timers.pending.size).toBe(0);
    supervisor.start();
    expect(launcher.processes).toHaveLength(1);
  });

  it('should end the tree when the server does not exit before the deadline', async () => {
    const { launcher, timers, supervisor, killed } = create({ exitsOnShutdown: false });
    supervisor.start();

    const closing = supervisor.close();
    expect(timers.delays).toEqual([10_000]);
    expect(killed).toEqual([]);
    timers.fire();
    await closing;

    expect(killed).toEqual([100]);
    expect(launcher.current.sent).toEqual([{ type: 'shutdown' }]);
  });

  it('should share one shutdown and one announcement between simultaneous closes', async () => {
    const { launcher, supervisor, killed, events } = create();
    supervisor.start();

    await Promise.all([supervisor.close(), supervisor.close()]);

    expect(events).toEqual([{ type: 'closing' }]);
    expect(launcher.current.sent).toEqual([{ type: 'shutdown' }]);
    expect(killed).toEqual([100]);
  });

  it('should wait for a shutdown that is still ending the tree', async () => {
    let release: () => void = () => undefined;
    const { supervisor } = create({
      killGate: new Promise<void>((resolve) => {
        release = resolve;
      }),
    });
    supervisor.start();
    const restarting = supervisor.restart();
    await rs.waitFor(() => expect(supervisor['child']).toBeUndefined());
    let closed = false;

    const closing = supervisor.close().then(() => {
      closed = true;
    });
    await Promise.resolve();
    expect(closed).toBe(false);
    release();
    await Promise.all([restarting, closing]);

    expect(closed).toBe(true);
  });

  it('should do nothing when closed without a server', async () => {
    const { supervisor, killed } = create();

    await supervisor.close();

    expect(killed).toEqual([]);
  });

  it('should skip ending the tree of a server that has no pid', async () => {
    const { launcher, supervisor, killed } = create();
    launcher.pidless = true;
    supervisor.start();

    await supervisor.close();

    expect(killed).toEqual([]);
  });
});
