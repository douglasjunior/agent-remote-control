import { mergeMacFeeds } from './mac-feeds.mjs';


const feed = (arch: string) => [
  'version: 1.2.0',
  'files:',
  `  - url: ARC-${arch}.zip`,
  `    sha512: zip-${arch}`,
  '    size: 10',
  `  - url: ARC-${arch}.dmg`,
  `    sha512: dmg-${arch}`,
  '    size: 20',
  `path: ARC-${arch}.zip`,
  `sha512: zip-${arch}`,
  'releaseDate: \'2026-12-05T00:00:00.000Z\'',
  '',
].join('\n');

describe('mergeMacFeeds', () => {
  it('should list the files of every architecture in the first feed', () => {
    expect(mergeMacFeeds([feed('arm64'), feed('x64').replace(/\n/g, '\r\n')])).toBe([
      'version: 1.2.0',
      'files:',
      '  - url: ARC-arm64.zip',
      '    sha512: zip-arm64',
      '    size: 10',
      '  - url: ARC-arm64.dmg',
      '    sha512: dmg-arm64',
      '    size: 20',
      '  - url: ARC-x64.zip',
      '    sha512: zip-x64',
      '    size: 10',
      '  - url: ARC-x64.dmg',
      '    sha512: dmg-x64',
      '    size: 20',
      'path: ARC-arm64.zip',
      'sha512: zip-arm64',
      'releaseDate: \'2026-12-05T00:00:00.000Z\'',
      '',
    ].join('\n'));
  });

  it('should keep a single feed as it is', () => {
    expect(mergeMacFeeds([feed('arm64')])).toBe(feed('arm64'));
  });

  it('should refuse no feed and a feed without files', () => {
    expect(() => mergeMacFeeds([])).toThrow('No latest-mac.yml to merge');
    expect(() => mergeMacFeeds(['version: 1.2.0'])).toThrow('A latest-mac.yml has no files list');
  });
});
