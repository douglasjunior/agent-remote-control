import type { IGitAvailabilityPort } from '../ports/git-availability.port.js';


export class StubGitAvailability implements IGitAvailabilityPort {
  constructor(public available = true) {}

  async isAvailable(): Promise<boolean> {
    return this.available;
  }
}
