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
    ['a TTY', true, true],
    ['no TTY', false, false],
  ])('should report the console colors for %s', (_name, isTTY, expected) => {
    rs.stubEnv('NO_COLOR', undefined);
    rs.stubEnv('FORCE_COLOR', undefined);
    process.stdout.isTTY = isTTY;

    expect(new ProcessTerminalAdapter().colors).toBe(expected);
  });
});
