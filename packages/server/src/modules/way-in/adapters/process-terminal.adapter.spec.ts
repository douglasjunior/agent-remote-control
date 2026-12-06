import { ProcessTerminalAdapter } from './process-terminal.adapter.js';


describe('ProcessTerminalAdapter', () => {
  const originalIsTTY = process.stdout.isTTY;

  afterEach(() => {
    process.stdout.isTTY = originalIsTTY;
    rs.unstubAllEnvs();
    rs.restoreAllMocks();
  });

  it('should write to stdout', () => {
    const write = rs.spyOn(process.stdout, 'write').mockImplementation(() => true);

    new ProcessTerminalAdapter().write('banner');

    expect(write).toHaveBeenCalledWith('banner');
  });

  it.each([
    ['a TTY without NO_COLOR', true, '', true],
    ['a TTY with NO_COLOR', true, '1', false],
    ['no TTY', false, '', false],
  ])('should report colors for %s', (_name, isTTY, noColor, expected) => {
    rs.stubEnv('NO_COLOR', noColor);
    process.stdout.isTTY = isTTY;

    expect(new ProcessTerminalAdapter().colors).toBe(expected);
  });
});
