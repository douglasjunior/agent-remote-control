import { join } from 'node:path';

import { verifyAppImage } from './appimage-verification.mjs';


type AppImageVerificationDependencies = Parameters<typeof verifyAppImage>[0]['deps'];

const RELEASE = join('/release');
const APPIMAGE = join(RELEASE, 'ARC-x86_64.AppImage');
const FEED = join(RELEASE, 'latest-linux.yml');
const CONFIG = join('/desktop', 'electron-builder.yml');
const INFORMATION = 'gh-releases-zsync|octo|arc|latest|ARC-x86_64.AppImage.zsync';

const config = ['appId: arc', 'publish:', '  provider: github', '  owner: octo', '  repo: arc', ''].join('\n');

function feed({ size = 5_000, sha512 = 'file-sha512', blockMapSize = 300 } = {}) {
  return [
    'version: 1.2.3',
    'files:',
    '  - url: ARC-x86_64.AppImage',
    `    sha512: ${sha512}`,
    `    size: ${size}`,
    `    blockMapSize: ${blockMapSize}`,
    'path: ARC-x86_64.AppImage',
    `sha512: ${sha512}`,
    '',
  ].join('\n');
}

function zsync({ length = 5_000, sha1 = 'file-sha1', url = 'ARC-x86_64.AppImage' } = {}) {
  return [
    'zsync: 0.6.2',
    'Filename: ARC-x86_64.AppImage',
    'Blocksize: 4096',
    `Length: ${length}`,
    `URL: ${url}`,
    `SHA-1: ${sha1}`,
    '',
    '\u0001\u0002binary checksums',
  ].join('\n');
}

function createDependencies({ feedText = feed(), zsyncText = zsync(), information = `${INFORMATION}\n` } = {}) {
  const texts: Record<string, string> = { [CONFIG]: config, [FEED]: feedText, [`${APPIMAGE}.zsync`]: zsyncText };
  const runs: { command: string; args: string[] }[] = [];
  const deps: AppImageVerificationDependencies = {
    readText: async path => texts[path],
    read: async (_path, position, length) => {
      const bytes = Buffer.alloc(5_000);
      bytes.writeUInt32BE(300, 5_000 - 4);
      return bytes.subarray(position, position + length);
    },
    size: async () => 5_000,
    hash: async (_path, algorithm) => algorithm === 'sha512' ? 'file-sha512' : 'file-sha1',
    run: async (command, args) => {
      runs.push({ command, args });
      return information;
    },
  };
  return { deps, runs };
}

describe('verifyAppImage', () => {
  it('should pass an AppImage whose update information, feed and .zsync match it', async () => {
    const { deps, runs } = createDependencies();

    await expect(verifyAppImage({ appImage: APPIMAGE, feed: FEED, config: CONFIG, deps })).resolves.toBe(
      'ARC-x86_64.AppImage: update information, latest-linux.yml size, latest-linux.yml sha512, latest-linux.yml blockMapSize, .zsync Length, .zsync SHA-1, .zsync URL match.',
    );
    expect(runs).toEqual([{ command: APPIMAGE, args: ['--appimage-updateinformation'] }]);
  });

  it('should list every mismatch', async () => {
    const { deps } = createDependencies({
      information: '\n',
      feedText: feed({ size: 4_000, sha512: 'stale-sha512', blockMapSize: 200 }),
      zsyncText: zsync({ length: 4_000, sha1: 'stale-sha1', url: 'https://example.com/ARC.AppImage' }),
    });

    await expect(verifyAppImage({ appImage: APPIMAGE, feed: FEED, config: CONFIG, deps })).rejects.toThrow([
      'ARC-x86_64.AppImage is not ready for its updaters:',
      `- update information is "", expected "${INFORMATION}"`,
      '- latest-linux.yml size is 4000, expected 5000',
      '- latest-linux.yml sha512 is "stale-sha512", expected "file-sha512"',
      '- latest-linux.yml blockMapSize is 200, expected 300',
      '- .zsync Length is "4000", expected "5000"',
      '- .zsync SHA-1 is "stale-sha1", expected "file-sha1"',
      '- .zsync URL is "https://example.com/ARC.AppImage", expected "ARC-x86_64.AppImage"',
    ].join('\n'));
  });

  it('should report a feed that does not list the AppImage', async () => {
    const { deps } = createDependencies({ feedText: 'version: 1.2.3\nfiles: []\n' });

    await expect(verifyAppImage({ appImage: APPIMAGE, feed: FEED, config: CONFIG, deps }))
      .rejects.toThrow('- latest-linux.yml size is undefined, expected 5000');
  });
});
