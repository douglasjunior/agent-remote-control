import type { ChildProcess } from 'node:child_process';

import type { ChildProcessRegistration, IChildProcessRegistryPort } from '../ports/child-process-registry.port.js';


/** Records what was registered and terminated; `terminate` resolves once a spec closes the child. */
export class StubChildProcessRegistry implements IChildProcessRegistryPort {
  readonly registered: { readonly child: ChildProcess; readonly registration: ChildProcessRegistration | undefined }[] = [];
  readonly terminated: ChildProcess[] = [];

  register(child: ChildProcess, registration?: ChildProcessRegistration): void {
    this.registered.push({ child, registration });
  }

  terminate(child: ChildProcess): Promise<void> {
    this.terminated.push(child);
    return new Promise(resolve => child.once('close', () => resolve()));
  }
}
