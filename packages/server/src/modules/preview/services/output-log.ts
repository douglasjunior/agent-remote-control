import { PREVIEW_OUTPUT_EVENT_BYTES } from '@agent-remote-control/protocol/preview';

import type { OutputMasker } from './output-masker.js';

/** The end of the output of one setup step or one phase of a service that is kept, in bytes. */
export const LOG_BYTES_KEPT = 64 * 1024;
/** The longest line kept, in bytes, so one line always fits a `preview.output` event: a longer one keeps its end. */
export const LINE_BYTES_KEPT = PREVIEW_OUTPUT_EVENT_BYTES - 1;
/** The longest line kept whole before its newline arrives, in bytes: past it, what arrived counts as a line. */
export const PENDING_LINE_BYTES = 4 * 1024;

const ANSI_SEQUENCE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[ -/]*[@-~]`, 'g');

/** What changed in a log: lines added at its end, or everything dropped. */
export type OutputLogEvent = { readonly kind: 'append'; readonly lines: readonly string[] } | { readonly kind: 'reset' };

/** The lines a log holds, and whether output before them was dropped to stay within `LOG_BYTES_KEPT`. */
export type OutputLogSnapshot = { readonly lines: readonly string[]; readonly cut: boolean };

/**
 * The end of the output of one setup step or one phase of a service: whole lines, without ANSI sequences, trailing
 * blanks or empty lines, with the values of the masker hidden, within `LOG_BYTES_KEPT`; a line longer than `LINE_BYTES_KEPT` keeps its end, on a character
 * boundary. A line is kept once its newline arrives, the process ends (`end`) or it passes `PENDING_LINE_BYTES`, and of
 * a line a carriage return rewrote (a progress bar) only what was written last. Listeners hear every change.
 */
export class OutputLog {
  private kept: string[] = [];
  private bytes = 0;
  private cut = false;
  private pending = '';
  private readonly listeners = new Set<(event: OutputLogEvent) => void>();

  constructor(private readonly masker: OutputMasker) {}

  snapshot(): OutputLogSnapshot {
    return { lines: [...this.kept], cut: this.cut };
  }

  /** Calls `listener` on every change; returns the function that stops it. */
  onEvent(listener: (event: OutputLogEvent) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  append(text: string): void {
    const parts = `${this.pending}${text}`.split('\n');
    this.pending = parts.pop()!;
    if (Buffer.byteLength(this.pending) > PENDING_LINE_BYTES) {
      parts.push(this.pending);
      this.pending = '';
    }
    this.keep(parts);
  }

  /** The process ended: what it wrote after its last newline is a line too. */
  end(): void {
    const last = this.pending;
    this.pending = '';
    this.keep([last]);
  }

  clear(): void {
    this.kept = [];
    this.bytes = 0;
    this.cut = false;
    this.pending = '';
    this.emit({ kind: 'reset' });
  }

  /** Masks the kept lines again, after the masker took other values, and tells the listeners to start over. */
  remask(): void {
    this.kept = this.kept.map(line => this.capped(this.masker.mask(line)));
    this.bytes = this.kept.reduce((total, line) => total + Buffer.byteLength(line) + 1, 0);
    while (this.bytes > LOG_BYTES_KEPT) {
      this.bytes -= Buffer.byteLength(this.kept.shift()!) + 1;
      this.cut = true;
    }
    this.emit({ kind: 'reset' });
  }

  private keep(parts: readonly string[]): void {
    const lines = parts.map(cleanLine).filter(line => line !== '').map(line => this.capped(this.masker.mask(line)));
    if (lines.length === 0) {
      return;
    }
    const kept = [...this.kept, ...lines];
    let bytes = this.bytes + lines.reduce((total, line) => total + Buffer.byteLength(line) + 1, 0);
    while (bytes > LOG_BYTES_KEPT) {
      bytes -= Buffer.byteLength(kept.shift()!) + 1;
      this.cut = true;
    }
    this.kept = kept;
    this.bytes = bytes;
    this.emit({ kind: 'append', lines: kept.slice(-lines.length) });
  }

  private capped(line: string): string {
    if (Buffer.byteLength(line) <= LINE_BYTES_KEPT) {
      return line;
    }
    this.cut = true;
    return tailBytes(line, LINE_BYTES_KEPT);
  }

  private emit(event: OutputLogEvent): void {
    this.listeners.forEach(listener => listener(event));
  }
}

/** A line as a terminal shows it: without ANSI sequences, what a carriage return rewrote or trailing blanks. */
function cleanLine(part: string): string {
  const text = part.replace(ANSI_SEQUENCE, '').replace(/\r+$/, '');
  return text.slice(text.lastIndexOf('\r') + 1).trimEnd();
}

/** The last `max` bytes of `text`, starting on a character boundary. */
function tailBytes(text: string, max: number): string {
  const bytes = Buffer.from(text);
  let start = Math.max(0, bytes.length - max);
  while (start < bytes.length && (bytes[start] & 0xC0) === 0x80) {
    start += 1;
  }
  return bytes.subarray(start).toString();
}
