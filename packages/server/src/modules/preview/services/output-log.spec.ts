import { LINE_BYTES_KEPT, LOG_BYTES_KEPT, OutputLog, type OutputLogEvent, PENDING_LINE_BYTES } from './output-log.js';
import { MASK, OutputMasker } from './output-masker.js';


function logWithEvents(masker = new OutputMasker()): { readonly log: OutputLog; readonly events: OutputLogEvent[] } {
  const log = new OutputLog(masker);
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
    const log = new OutputLog(new OutputMasker());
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

  describe('masking', () => {
    function maskerOf(...values: string[]): OutputMasker {
      const masker = new OutputMasker();
      masker.replace(values);
      return masker;
    }

    it('should mask a value in the middle of a line', () => {
      const { log, events } = logWithEvents(maskerOf('s3cret-value'));

      log.append('connecting with s3cret-value now\n');

      expect(log.snapshot().lines).toEqual([`connecting with ${MASK} now`]);
      expect(events).toEqual([{ kind: 'append', lines: [`connecting with ${MASK} now`] }]);
    });

    it('should mask a value that ANSI sequences split, once they are removed', () => {
      const { log } = logWithEvents(maskerOf('s3cret-value'));

      log.append('key=s3cret\u001B[0m-value\n');

      expect(log.snapshot().lines).toEqual([`key=${MASK}`]);
    });

    it('should mask before the line cap, so a value that straddles the cut shows no part of it', () => {
      const value = 'abcdefghij-secret';
      const { log } = logWithEvents(maskerOf(value));
      const suffix = 'y'.repeat(LINE_BYTES_KEPT - 5);

      log.append(`${'x'.repeat(10)}${value}${suffix}\n`);

      expect(log.snapshot()).toEqual({ lines: [`•${suffix}`], cut: true });
    });

    it('should cut a line that is longer than the cap once masked, keeping its end', () => {
      const { log } = logWithEvents(maskerOf('abcde'));

      log.append(`abcde${'z'.repeat(LINE_BYTES_KEPT)}\n`);

      expect(log.snapshot()).toEqual({ lines: ['z'.repeat(LINE_BYTES_KEPT)], cut: true });
    });

    it('should mask again the kept lines that held a value the masker took, telling the readers to start over', () => {
      const masker = new OutputMasker();
      const { log, events } = logWithEvents(masker);
      log.append('token=other-secret\nplain\n');

      masker.replace(['other-secret']);
      log.remask();

      expect(log.snapshot().lines).toEqual([`token=${MASK}`, 'plain']);
      expect(events.at(-1)).toEqual({ kind: 'reset' });
    });

    it('should drop the oldest lines and cut when masked lines outgrow the bytes kept', () => {
      const masker = new OutputMasker();
      const { log } = logWithEvents(masker);
      const count = Math.floor(LOG_BYTES_KEPT / 6) - 1;
      log.append('abcde\n'.repeat(count));
      expect(log.snapshot()).toMatchObject({ cut: false });

      masker.replace(['abcde']);
      log.remask();

      const { lines, cut } = log.snapshot();
      expect(cut).toBe(true);
      expect(lines.length).toBeLessThan(count);
      expect(lines.every(line => line === MASK)).toBe(true);
    });

    it('should cap a line again when masking made it longer than a line may be', () => {
      const masker = new OutputMasker();
      const { log } = logWithEvents(masker);
      log.append(`${'abcde'.repeat(LINE_BYTES_KEPT / 5 - 1)}\n`);

      masker.replace(['abcde']);
      log.remask();

      const [line] = log.snapshot().lines;
      expect(Buffer.byteLength(line)).toBeLessThanOrEqual(LINE_BYTES_KEPT);
      expect(log.snapshot().cut).toBe(true);
    });
  });
});
