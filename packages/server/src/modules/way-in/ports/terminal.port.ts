export const ITerminalPort = Symbol('ITerminalPort');

/** The terminal of the process, where what must never reach a log file is written. */
export interface ITerminalPort {
  /** Whether the terminal shows colors: a TTY and no `NO_COLOR`. */
  readonly colors: boolean;
  write(text: string): void;
}
