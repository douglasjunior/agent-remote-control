import { originOf } from './origin.js';


describe('originOf', () => {
  it.each([
    ['app://arc/c/1?x=1#y', 'app://arc'],
    ['http://127.0.0.1:5174/', 'http://127.0.0.1:5174'],
    ['https://example.com:443/docs', 'https://example.com'],
  ])('should give the scheme and host of %s', (address, origin) => {
    expect(originOf(address)).toBe(origin);
  });

  it.each([['not a url'], ['file:///etc/passwd'], ['about:blank'], ['']])('should give none for %s', (address) => {
    expect(originOf(address)).toBeUndefined();
  });
});
