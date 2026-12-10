import { LOG_BYTES_KEPT, OutputTail } from './output-tail.js';


describe('OutputTail', () => {
  it('should keep the lines without ANSI sequences, trailing blanks or empty lines', () => {
    const tail = new OutputTail();

    tail.append('\u001B[31merror\u001B[0m: port in use  \r\n\nretrying\n');

    expect(tail.lines).toEqual(['error: port in use', 'retrying']);
    expect(tail.isCut).toBe(false);
  });

  it('should drop the oldest lines past the byte cap and say the output was cut', () => {
    const tail = new OutputTail();
    const line = 'x'.repeat(1_023);

    for (let index = 0; index < 65; index += 1) {
      tail.append(line);
    }

    expect(tail.lines).toHaveLength(64);
    expect(tail.isCut).toBe(true);
  });

  it('should keep the end of a single line longer than the cap, on a character boundary', () => {
    const tail = new OutputTail();

    tail.append(`start${'é'.repeat(LOG_BYTES_KEPT)}`);

    expect(tail.lines).toHaveLength(1);
    expect(Buffer.byteLength(tail.lines[0])).toBeLessThan(LOG_BYTES_KEPT);
    expect(tail.lines[0].startsWith('é')).toBe(true);
    expect(tail.isCut).toBe(true);
  });

  it('should start over when cleared', () => {
    const tail = new OutputTail();
    tail.append('x'.repeat(LOG_BYTES_KEPT * 2));

    tail.clear();
    tail.append('fresh');

    expect(tail.lines).toEqual(['fresh']);
    expect(tail.isCut).toBe(false);
  });
});
