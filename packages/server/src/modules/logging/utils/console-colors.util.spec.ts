import { consoleColors } from './console-colors.util.js';


describe('consoleColors', () => {
  const originalIsTTY = process.stdout.isTTY;

  afterEach(() => {
    process.stdout.isTTY = originalIsTTY;
    rs.unstubAllEnvs();
  });

  it.each([
    ['a terminal', true, undefined, undefined, true],
    ['a pipe', false, undefined, undefined, false],
    ['a terminal with NO_COLOR', true, '1', undefined, false],
    ['a pipe with FORCE_COLOR', false, undefined, '1', true],
    ['a pipe with an empty FORCE_COLOR', false, undefined, '', true],
    ['a terminal with FORCE_COLOR=0', true, undefined, '0', false],
    ['a terminal with FORCE_COLOR=false', true, undefined, 'false', false],
    ['a pipe with FORCE_COLOR and NO_COLOR', false, '1', '1', false],
  ])('should answer for %s', (_case, isTTY, noColor, forceColor, expected) => {
    process.stdout.isTTY = isTTY;
    rs.stubEnv('NO_COLOR', noColor);
    rs.stubEnv('FORCE_COLOR', forceColor);

    expect(consoleColors()).toBe(expected);
  });
});
