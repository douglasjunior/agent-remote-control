import type { IServerRestartPort } from '../ports/server-restart.port.js';


export class StubServerRestart implements IServerRestartPort {
  restarts = 0;

  constructor(public available = false) {}

  canRestart(): boolean {
    return this.available;
  }

  restart(): Promise<boolean> {
    if (this.available) {
      this.restarts += 1;
    }
    return Promise.resolve(this.available);
  }
}
