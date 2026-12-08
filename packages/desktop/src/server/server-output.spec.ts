import { IOutputLogFile, MAX_LOG_BYTES, ServerOutput } from './server-output.js';


class MemoryLogFile implements IOutputLogFile {
  text = '';
  rotations = 0;
  extraSize = 0;

  size() {
    return this.text.length + this.extraSize;
  }

  append(text: string) {
    this.text += text;
  }

  rotate() {
    this.rotations++;
    this.text = '';
    this.extraSize = 0;
  }
}

function create() {
  const file = new MemoryLogFile();
  return { file, output: new ServerOutput(file, () => new Date('2026-01-02T03:04:05.000Z')) };
}

describe('ServerOutput', () => {
  it('should log each complete line with its time and source and wait for the rest of a partial one', () => {
    const { file, output } = create();

    output.write('stdout', 'first\nsec');
    output.write('stdout', 'ond\r\n');
    output.write('stderr', 'oops\n');

    expect(file.text).toBe(
      '2026-01-02T03:04:05.000Z [stdout] first\n'
      + '2026-01-02T03:04:05.000Z [stdout] second\n'
      + '2026-01-02T03:04:05.000Z [stderr] oops\n',
    );
    expect(output.last()).toEqual(['first', 'second', 'oops']);
  });

  it('should drop the terminal colors from the log and the kept lines', () => {
    const { file, output } = create();

    output.write('stdout', '\u001b[32m[Nest] 42  - \u001b[39m\u001b[32mLOG\u001b[39m \u001b[33m[App]\u001b[39m ready\n');

    expect(file.text).toBe('2026-01-02T03:04:05.000Z [stdout] [Nest] 42  - LOG [App] ready\n');
    expect(output.last()).toEqual(['[Nest] 42  - LOG [App] ready']);
  });

  it('should keep the last 200 lines only', () => {
    const { output } = create();

    output.write('stdout', Array.from({ length: 250 }, (_, index) => `line ${index}\n`).join(''));

    expect(output.last()).toHaveLength(200);
    expect(output.last()[0]).toBe('line 50');
    expect(output.last().at(-1)).toBe('line 249');
  });

  it('should return a copy of the last lines', () => {
    const { output } = create();
    output.write('stdout', 'a\n');

    output.last().push('b');

    expect(output.last()).toEqual(['a']);
  });

  it('should rotate the file before it passes the limit', () => {
    const { file, output } = create();
    file.extraSize = MAX_LOG_BYTES;

    output.write('stdout', 'a\n');

    expect(file.rotations).toBe(1);
    expect(file.text).toContain('[stdout] a');
  });

  it('should not rotate a file under the limit', () => {
    const { file, output } = create();

    output.write('stdout', 'a\n');

    expect(file.rotations).toBe(0);
  });

  it('should replace a hidden secret in the log and in the kept lines', () => {
    const { file, output } = create();
    output.hide('s3cret');

    output.write('stdout', 'token=s3cret and s3cret\n');

    expect(file.text).not.toContain('s3cret');
    expect(output.last()).toEqual(['token=*** and ***']);
  });
});
