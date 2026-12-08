import { consoleColors } from './console-colors.util.js';


describe('consoleColors', () => {
  const tty = Object.getOwnPropertyDescriptor(process.stdout, 'isTTY');
  const noColor = process.env.NO_COLOR;

  afterEach(() => {
    if (tty) {
      Object.defineProperty(process.stdout, 'isTTY', tty);
    } else {
      delete (process.stdout as { isTTY?: boolean }).isTTY;
    }
    if (noColor === undefined) {
      delete process.env.NO_COLOR;
    } else {
      process.env.NO_COLOR = noColor;
    }
  });

  it.each([
    ['a terminal', true, undefined, true],
    ['a pipe', false, undefined, false],
    ['a terminal with NO_COLOR', true, '1', false],
  ])('should answer for %s', (_case, isTTY, noColorValue, expected) => {
    Object.defineProperty(process.stdout, 'isTTY', { value: isTTY, configurable: true, writable: true });
    if (noColorValue === undefined) {
      delete process.env.NO_COLOR;
    } else {
      process.env.NO_COLOR = noColorValue;
    }

    expect(consoleColors()).toBe(expected);
  });
});
