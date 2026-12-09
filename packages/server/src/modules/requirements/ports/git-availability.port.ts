/** Whether the machine has a `git` that runs, which the projects and the task folders need. */
export interface IGitAvailabilityPort {
  /** Reads the merged `PATH` once a read still running settles; the requirements check refreshes it first when asked to. */
  isAvailable(): Promise<boolean>;
}

export const IGitAvailabilityPort = Symbol('IGitAvailabilityPort');
