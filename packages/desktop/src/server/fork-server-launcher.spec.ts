import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';

import { ForkServerLauncher } from './fork-server-launcher.js';
import { ServerLaunch } from './server-launch.js';


class FakeChild extends EventEmitter {
  pid = 99;
  connected = true;
  stdout = new PassThrough();
  stderr = new PassThrough();
  sent: unknown[] = [];

  send(message: unknown) {
    this.sent.push(message);
  }
}

const launch: ServerLaunch = { entry: '/server/main.js', nodePath: '/node', env: { PORT: '4317' } };

function create(platform: NodeJS.Platform) {
  const child = new FakeChild();
  const calls: { command: string; args: readonly string[]; options: any }[] = [];
  const spawnProcess = ((command: string, args: readonly string[], options: any) => {
    calls.push({ command, args, options });
    return child;
  }) as unknown as typeof spawn;
  const process = new ForkServerLauncher(spawnProcess, { PATH: '/bin', PORT: '1' }, platform).launch(launch);
  return { child, calls, process };
}

describe('ForkServerLauncher', () => {
  it('should spawn the bundled node on the server entry with an IPC channel and the merged environment', () => {
    const { calls } = create('linux');

    expect(calls).toHaveLength(1);
    expect(calls[0].command).toBe('/node');
    expect(calls[0].args).toEqual(['/server/main.js']);
    expect(calls[0].options).toEqual({
      env: { PATH: '/bin', PORT: '4317' },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      windowsHide: true,
      detached: true,
    });
  });

  it('should not detach on Windows, where it would open a console', () => {
    expect(create('win32').calls[0].options.detached).toBe(false);
  });

  it('should expose the pid and send messages while connected', () => {
    const { child, process } = create('linux');

    process.send({ type: 'shutdown' });
    child.connected = false;
    process.send({ type: 'shutdown' });

    expect(process.pid).toBe(99);
    expect(child.sent).toEqual([{ type: 'shutdown' }]);
  });

  it('should pass on the messages, the output and the exit', () => {
    const { child, process } = create('linux');
    const events: unknown[] = [];
    process.onMessage(message => events.push(message));
    process.onOutput((source, chunk) => events.push([source, chunk]));
    process.onExit(code => events.push(['exit', code]));

    child.emit('message', { type: 'restart' });
    child.stdout.write('out');
    child.stderr.write('err');
    child.emit('exit', 3);

    expect(events).toEqual([{ type: 'restart' }, ['stdout', 'out'], ['stderr', 'err'], ['exit', 3]]);
  });

  it('should report a failure to start as an exit without a code', () => {
    const { child, process } = create('linux');
    const codes: (number | null)[] = [];
    process.onExit(code => codes.push(code));

    child.emit('error', new Error('ENOENT'));

    expect(codes).toEqual([null]);
  });

  it('should tolerate a child without output pipes', () => {
    const { child, process } = create('linux');
    (child as { stdout: unknown }).stdout = null;
    (child as { stderr: unknown }).stderr = null;

    expect(() => process.onOutput(() => undefined)).not.toThrow();
  });

  it('should report the exit once when an error and an exit both arrive', () => {
    const { child, process } = create('linux');
    const codes: (number | null)[] = [];
    process.onExit(code => codes.push(code));

    child.emit('error', new Error('kill failed'));
    child.emit('exit', 1);

    expect(codes).toEqual([null]);
  });
});
