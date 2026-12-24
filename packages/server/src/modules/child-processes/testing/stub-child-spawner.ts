import type { ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';

import type { ChildSpawnOptions, IChildSpawnerPort } from '../ports/child-spawner.port.js';


/** `input` holds what the child was given before its stdin ended. */
export type FakeChildStdin = EventEmitter & { input: string | undefined; end: (text: string) => void };

export type FakeChildProcess = EventEmitter & { stdin: FakeChildStdin; stdout: EventEmitter; stderr: EventEmitter; pid: number };

/** Records what was started and hands back a child the spec drives by emitting its events. */
export class StubChildSpawner implements IChildSpawnerPort {
  readonly spawned: { readonly command: string; readonly args: readonly string[]; readonly options: ChildSpawnOptions | undefined; readonly child: FakeChildProcess }[] = [];

  spawn(command: string, args: readonly string[], options?: ChildSpawnOptions): ChildProcess {
    const stdin: FakeChildStdin = Object.assign(new EventEmitter(), {
      input: undefined,
      end(this: FakeChildStdin, text: string) {
        this.input = text;
      },
    });
    const child: FakeChildProcess = Object.assign(new EventEmitter(), { stdin, stdout: new EventEmitter(), stderr: new EventEmitter(), pid: 4321 + this.spawned.length });
    this.spawned.push({ command, args, options, child });
    return child as unknown as ChildProcess;
  }

  /** The child of the last start. */
  get last(): FakeChildProcess {
    return this.spawned.at(-1)!.child;
  }
}
