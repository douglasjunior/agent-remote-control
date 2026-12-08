import type { ITurnActivityPort } from '../ports/turn-activity.port.js';


/** Plays the running turns with `set`, which tells the listeners as the orchestrator does when the count changes. */
export class StubTurnActivityPort implements ITurnActivityPort {
  private readonly listeners = new Set<(runningTurns: number) => void>();
  private count = 0;

  runningTurns(): number {
    return this.count;
  }

  onRunningTurnsChange(listener: (runningTurns: number) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  set(runningTurns: number): void {
    this.count = runningTurns;
    this.listeners.forEach(listener => listener(runningTurns));
  }

  get listening(): number {
    return this.listeners.size;
  }
}
