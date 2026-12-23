import { pageAddress, previewSessionAddress, typedPath } from './preview-address.js';


describe('previewSessionAddress', () => {
  it('should put the session in the query of the path, before its hash', () => {
    expect(previewSessionAddress('https://preview.example.com', 'abc', '/')).toBe('https://preview.example.com/?__arc_session=abc');
    expect(previewSessionAddress('https://preview.example.com', 'abc', '/a?q=1#top')).toBe('https://preview.example.com/a?q=1&__arc_session=abc#top');
  });
});

describe('pageAddress', () => {
  it('should take the session out of the reported path and keep the rest', () => {
    expect(pageAddress('/a?flag&__arc_session=abc#top')).toBe('/a?flag#top');
    expect(pageAddress('/a?q=1')).toBe('/a?q=1');
  });
});

describe('typedPath', () => {
  it.each([
    ['', '/'],
    ['  /a  ', '/a'],
    ['a/b?q=1#x', '/a/b?q=1#x'],
    ['https://evil.example/a?q=1', '/a?q=1'],
    ['HTTP://localhost:5201', '/'],
    ['https://host?q=1', '/?q=1'],
    ['//evil.example/a', '/evil.example/a'],
    ['\\\\evil.example', '/evil.example'],
  ])('should read %j as a path of the preview', (typed, expected) => {
    expect(typedPath(typed)).toBe(expected);
  });
});
