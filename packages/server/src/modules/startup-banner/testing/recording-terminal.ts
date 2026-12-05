import type { ITerminalPort } from '../ports/terminal.port.js';


export class RecordingTerminal implements ITerminalPort {
  readonly writes: string[] = [];

  constructor(readonly colors = false) {}

  write(text: string): void {
    this.writes.push(text);
  }
}
