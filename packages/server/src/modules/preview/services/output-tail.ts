/** The tail of the output of a step that a failure keeps, in bytes. */
export const LOG_BYTES_KEPT = 64 * 1024;

const ANSI_SEQUENCE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[ -/]*[@-~]`, 'g');

/**
 * The end of the output of one setup step or one service: lines without ANSI sequences or trailing blanks, within
 * `LOG_BYTES_KEPT`; a single line longer than that keeps its end, on a character boundary.
 */
export class OutputTail {
  private kept: string[] = [];
  private bytes = 0;
  private cut = false;

  get lines(): readonly string[] {
    return this.kept;
  }

  /** Whether output before `lines` was dropped to stay within the cap. */
  get isCut(): boolean {
    return this.cut;
  }

  append(text: string): void {
    const lines = text.replace(ANSI_SEQUENCE, '').split(/\r?\n/).map(line => line.trimEnd()).filter(line => line !== '');
    const kept = [...this.kept, ...lines];
    let bytes = this.bytes + lines.reduce((total, line) => total + Buffer.byteLength(line) + 1, 0);
    while (bytes > LOG_BYTES_KEPT && kept.length > 1) {
      bytes -= Buffer.byteLength(kept.shift()!) + 1;
      this.cut = true;
    }
    if (bytes > LOG_BYTES_KEPT) {
      kept[0] = tailBytes(kept[0], LOG_BYTES_KEPT - 1);
      bytes = Buffer.byteLength(kept[0]) + 1;
      this.cut = true;
    }
    this.kept = kept;
    this.bytes = bytes;
  }

  clear(): void {
    this.kept = [];
    this.bytes = 0;
    this.cut = false;
  }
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
