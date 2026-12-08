import { stripVTControlCharacters } from 'node:util';


export interface IOutputLogFile {
  size(): number;
  append(text: string): void;
  /** Moves the current file aside, replacing the previous one, so the next append starts a new file. */
  rotate(): void;
}

export const MAX_LOG_BYTES = 5 * 1024 * 1024;
const MAX_KEPT_LINES = 200;

export type OutputSource = 'stdout' | 'stderr';

/**
 * What the server prints: the last lines in memory for the error screen, and every line in a log file that rotates.
 * The server's terminal banner stays off under the app, so the access token is not in the output; a secret the app
 * knows is still replaced before anything is kept. The colors and other terminal codes of the output are dropped, so the
 * log reads as text in an editor and on the error screen.
 */
export class ServerOutput {
  private readonly lines: string[] = [];
  private readonly partial: Record<OutputSource, string> = { stdout: '', stderr: '' };
  private secret?: string;

  constructor(
    private readonly file: IOutputLogFile,
    private readonly now: () => Date,
  ) {}

  hide(secret: string): void {
    this.secret = secret;
  }

  write(source: OutputSource, chunk: string): void {
    const pieces = (this.partial[source] + chunk).split(/\r?\n/);
    this.partial[source] = pieces.pop() ?? '';
    for (const piece of pieces) {
      this.keep(source, piece);
    }
  }

  last(): string[] {
    return [...this.lines];
  }

  private keep(source: OutputSource, text: string): void {
    const plain = stripVTControlCharacters(text);
    const line = this.secret ? plain.replaceAll(this.secret, '***') : plain;
    this.lines.push(line);
    if (this.lines.length > MAX_KEPT_LINES) {
      this.lines.shift();
    }
    const entry = `${this.now().toISOString()} [${source}] ${line}\n`;
    if (this.file.size() + Buffer.byteLength(entry) > MAX_LOG_BYTES) {
      this.file.rotate();
    }
    this.file.append(entry);
  }
}
