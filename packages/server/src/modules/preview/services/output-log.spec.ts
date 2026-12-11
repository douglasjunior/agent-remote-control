import { LINE_BYTES_KEPT, LOG_BYTES_KEPT, OutputLog, type OutputLogEvent, PENDING_LINE_BYTES } from './output-log.js';


function logWithEvents(): { readonly log: OutputLog; readonly events: OutputLogEvent[] } {
  const log = new OutputLog();
  const events: OutputLogEvent[] = [];
  log.onEvent(event => events.push(event));
  return { log, events };
}

describe('OutputLog', () => {
  it('should keep the lines without ANSI sequences, trailing blanks or empty lines', () => {
    const { log, events } = logWithEvents();

    log.append('\u001B[31merror\u001B[0m: port in use  \r\n\nretrying\n');

    expect(log.snapshot()).toEqual({ lines: ['error: port in use', 'retrying'], cut: false });
    expect(events).toEqual([{ kind: 'append', lines: ['error: port in use', 'retrying'] }]);
  });

  it('should keep a line whole when it arrives in pieces, and the last one when the process ends', () => {
    const { log, events } = logWithEvents();

    log.append('compil');
    log.append('ing\nlisten');
    log.append('ing');
    expect(log.snapshot().lines).toEqual(['compiling']);
    log.end();
    log.end();

    expect(log.snapshot().lines).toEqual(['compiling', 'listening']);
    expect(events).toEqual([{ kind: 'append', lines: ['compiling'] }, { kind: 'append', lines: ['listening'] }]);
  });

  it('should keep what a carriage return wrote last in a line', () => {
    const { log } = logWithEvents();

    log.append('progress 10%\rprogress 50%\rprogress 100%\n');

    expect(log.snapshot().lines).toEqual(['progress 100%']);
  });

  it('should keep a line that never ends once it passes the pending cap', () => {
    const { log } = logWithEvents();

    log.append('x'.repeat(PENDING_LINE_BYTES + 1));

    expect(log.snapshot().lines).toEqual(['x'.repeat(PENDING_LINE_BYTES + 1)]);
  });

  it('should drop the oldest lines past the byte cap and say the output was cut', () => {
    const { log } = logWithEvents();
    const line = 'x'.repeat(1_023);

    for (let index = 0; index < 65; index += 1) {
      log.append(`${line}\n`);
    }

    expect(log.snapshot().lines).toHaveLength(64);
    expect(log.snapshot().cut).toBe(true);
  });

  it('should keep the end of a line longer than the line cap, on a character boundary, and send it as kept', () => {
    const { log, events } = logWithEvents();

    log.append(`start${'é'.repeat(LINE_BYTES_KEPT)}\n`);

    const [kept] = log.snapshot().lines;
    expect(Buffer.byteLength(kept)).toBeLessThanOrEqual(LINE_BYTES_KEPT);
    expect(kept.startsWith('é')).toBe(true);
    expect(log.snapshot().cut).toBe(true);
    expect(events).toEqual([{ kind: 'append', lines: [kept] }]);
  });

  it('should start over when cleared, telling its listeners, and stop telling one that unsubscribed', () => {
    const log = new OutputLog();
    const events: OutputLogEvent[] = [];
    const unsubscribe = log.onEvent(event => events.push(event));
    log.append(`${'x'.repeat(LOG_BYTES_KEPT * 2)}\npending`);

    log.clear();
    log.end();
    unsubscribe();
    log.append('fresh\n');

    expect(log.snapshot()).toEqual({ lines: ['fresh'], cut: false });
    expect(events.at(-1)).toEqual({ kind: 'reset' });
  });
});
