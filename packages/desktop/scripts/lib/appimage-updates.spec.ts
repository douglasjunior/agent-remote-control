import { join } from 'node:path';

import { appImageUpdateInformation, prepareAppImageUpdates } from './appimage-updates.mjs';


type Section = { name: string; size: number; fill?: number };
type AppImageUpdatesDependencies = Parameters<typeof prepareAppImageUpdates>[1];
type ArtifactEvent = Parameters<typeof prepareAppImageUpdates>[0];

const FEED = { provider: 'github', owner: 'octo', repo: 'arc' };
const INFORMATION = 'gh-releases-zsync|octo|arc|latest|ARC-x86_64.AppImage.zsync';
const FILE = join('/release', 'ARC-x86_64.AppImage');

/**
 * A little-endian ELF file with the given sections: the header, the sections' bytes, the section names and the section
 * header table, in that order, followed by a payload that stands for the squashfs image.
 */
function syntheticElf(sections: Section[], { is64 = true, littleEndian = true } = {}) {
  const headerSize = is64 ? 64 : 52;
  const entrySize = is64 ? 64 : 40;
  const all = [{ name: '', size: 0 }, ...sections, { name: '.shstrtab', size: 0 }];
  const names = new Map<string, number>();
  let namesText = '\0';
  for (const { name } of all.slice(1)) {
    names.set(name, namesText.length);
    namesText += `${name}\0`;
  }
  all[all.length - 1].size = namesText.length;

  const offsets: number[] = [];
  let cursor = headerSize;
  for (const section of all) {
    offsets.push(cursor);
    cursor += section.size;
  }
  const tableOffset = cursor;
  const payload = Buffer.from('squashfs image');
  const file = Buffer.alloc(tableOffset + entrySize * all.length + payload.length);

  file.set([0x7f, 0x45, 0x4c, 0x46, is64 ? 2 : 1, littleEndian ? 1 : 2]);
  if (is64) {
    file.writeBigUInt64LE(BigInt(tableOffset), 0x28);
    file.writeUInt16LE(entrySize, 0x3a);
    file.writeUInt16LE(all.length, 0x3c);
    file.writeUInt16LE(all.length - 1, 0x3e);
  } else {
    file.writeUInt32LE(tableOffset, 0x20);
    file.writeUInt16LE(entrySize, 0x2e);
    file.writeUInt16LE(all.length, 0x30);
    file.writeUInt16LE(all.length - 1, 0x32);
  }
  all.forEach((section, index) => {
    const entry = tableOffset + index * entrySize;
    file.writeUInt32LE(names.get(section.name) ?? 0, entry);
    if (is64) {
      file.writeBigUInt64LE(BigInt(offsets[index]), entry + 24);
      file.writeBigUInt64LE(BigInt(section.size), entry + 32);
    } else {
      file.writeUInt32LE(offsets[index], entry + 16);
      file.writeUInt32LE(section.size, entry + 20);
    }
    file.fill((section as Section).fill ?? 0, offsets[index], offsets[index] + section.size);
  });
  file.write(namesText, offsets[all.length - 1], 'latin1');
  payload.copy(file, file.length - payload.length);
  return { file, sectionOffset: (name: string) => offsets[all.findIndex(section => section.name === name)] };
}

function createDependencies(initial: Uint8Array) {
  const files = new Map([[FILE, Buffer.from(initial)]]);
  const steps: string[] = [];
  const deps: AppImageUpdatesDependencies = {
    read: async (path, position, length) => files.get(path)!.subarray(position, position + length),
    write: async (path, position, bytes) => {
      steps.push(`write ${position}`);
      files.get(path)!.set(bytes, position);
    },
    removeEmbeddedBlockmap: async (path, blockMapSize) => {
      steps.push(`remove ${path} ${blockMapSize}`);
    },
    appendBlockmap: async (path) => {
      steps.push(`append ${path}`);
      return { size: 2_000, sha512: 'new-sha512', blockMapSize: 77 };
    },
    run: async (command, args, options) => {
      steps.push(`run ${command} ${args.join(' ')} in ${options.cwd}`);
    },
    log: (message) => {
      steps.push(`log ${message}`);
    },
  };
  return { deps, steps, file: () => files.get(FILE)! };
}

function appImageEvent(overrides: Partial<ArtifactEvent> = {}): ArtifactEvent {
  return {
    file: FILE,
    target: { name: 'appImage' },
    updateInfo: { size: 1_000, sha512: 'old-sha512', blockMapSize: 50 },
    packager: { config: { publish: FEED }, appInfo: { version: '1.2.3' } },
    ...overrides,
  };
}

describe('appImageUpdateInformation', () => {
  it('should point at the .zsync of the latest release of the GitHub feed', () => {
    expect(appImageUpdateInformation({ publish: FEED }, 'ARC-x86_64.AppImage', '1.2.3')).toBe(INFORMATION);
  });

  it('should take the first feed of a list', () => {
    expect(appImageUpdateInformation({ publish: [FEED, { provider: 'generic' }] }, 'ARC-x86_64.AppImage', '1.2.3')).toBe(INFORMATION);
  });

  it('should prefer the feed of the AppImage, then the one of Linux, to the root one', () => {
    const linux = { provider: 'github', owner: 'linux-owner', repo: 'linux-repo' };
    const appImage = { provider: 'github', owner: 'appimage-owner', repo: 'appimage-repo' };

    expect(appImageUpdateInformation({ publish: FEED, linux: { publish: linux } }, 'A.AppImage', '1.2.3'))
      .toBe('gh-releases-zsync|linux-owner|linux-repo|latest|A.AppImage.zsync');
    expect(appImageUpdateInformation({ publish: FEED, linux: { publish: linux }, appImage: { publish: appImage } }, 'A.AppImage', '1.2.3'))
      .toBe('gh-releases-zsync|appimage-owner|appimage-repo|latest|A.AppImage.zsync');
  });

  it.each([
    ['no feed', {}],
    ['a platform that turns publishing off', { publish: FEED, linux: { publish: null } }],
    ['a provider name alone', { publish: 'github' }],
    ['another provider', { publish: { provider: 'generic', url: 'https://example.com' } }],
    ['a GitHub feed without its repo', { publish: { provider: 'github', owner: 'octo' } }],
  ])('should refuse %s', (_, config) => {
    expect(() => appImageUpdateInformation(config, 'ARC-x86_64.AppImage', '1.2.3'))
      .toThrow('The AppImage update information needs a GitHub publish feed with its owner and repo as the first one.');
  });

  it('should refuse a file name that holds the version', () => {
    expect(() => appImageUpdateInformation({ publish: FEED }, 'ARC-1.2.3-x86_64.AppImage', '1.2.3'))
      .toThrow('The AppImage file name ARC-1.2.3-x86_64.AppImage holds the version 1.2.3');
  });
});

describe('prepareAppImageUpdates', () => {
  it.each([
    ['64-bit', true],
    ['32-bit', false],
  ])('should write the update information into the .upd_info section of a %s runtime', async (_, is64) => {
    const elf = syntheticElf([{ name: '.text', size: 32, fill: 0xaa }, { name: '.upd_info', size: 1024, fill: 0xff }, { name: '.sha256_sig', size: 16 }], { is64 });
    const { deps, file } = createDependencies(elf.file);

    await prepareAppImageUpdates(appImageEvent(), deps);

    const offset = elf.sectionOffset('.upd_info');
    const expected = Buffer.from(elf.file);
    expected.fill(0, offset, offset + 1024);
    expected.write(INFORMATION, offset, 'latin1');
    expect(file()).toEqual(expected);
  });

  it('should replace the embedded block map, give its update info to the feed and write the .zsync', async () => {
    const elf = syntheticElf([{ name: '.upd_info', size: 1024 }]);
    const { deps, steps } = createDependencies(elf.file);
    const event = appImageEvent();

    await prepareAppImageUpdates(event, deps);

    expect(event.updateInfo).toEqual({ size: 2_000, sha512: 'new-sha512', blockMapSize: 77 });
    expect(steps).toEqual([
      `remove ${FILE} 50`,
      `write ${elf.sectionOffset('.upd_info')}`,
      `append ${FILE}`,
      `run zsyncmake -u ARC-x86_64.AppImage -o ARC-x86_64.AppImage.zsync ARC-x86_64.AppImage in ${join('/release')}`,
      `log ARC-x86_64.AppImage: update information "${INFORMATION}", ARC-x86_64.AppImage.zsync written.`,
    ]);
  });

  it.each([
    ['no target', null],
    ['another target', { name: 'nsis' }],
  ])('should leave an artifact of %s alone', async (_, target) => {
    const { deps, steps } = createDependencies(Buffer.alloc(0));
    const event = appImageEvent({ file: join('/release', 'ARC-x86_64.AppImage.blockmap'), target });

    await prepareAppImageUpdates(event, deps);

    expect(steps).toEqual([]);
    expect(event.updateInfo).toEqual({ size: 1_000, sha512: 'old-sha512', blockMapSize: 50 });
  });

  it('should fail when electron-builder embedded no block map', async () => {
    const { deps, steps } = createDependencies(syntheticElf([{ name: '.upd_info', size: 1024 }]).file);

    await expect(prepareAppImageUpdates(appImageEvent({ updateInfo: { size: 1_000, sha512: 'old-sha512' } }), deps))
      .rejects.toThrow('electron-builder built ARC-x86_64.AppImage without an embedded block map');
    expect(steps).toEqual([]);
  });

  it.each([
    ['a file too short for an ELF header', Buffer.from([0x7f, 0x45]), 'does not start with an ELF runtime.'],
    ['a file that is not ELF', Buffer.from('#!/bin/sh\necho'), 'does not start with an ELF runtime.'],
    ['a big-endian runtime', syntheticElf([{ name: '.upd_info', size: 1024 }], { littleEndian: false }).file, 'is not a little-endian 32 or 64-bit one.'],
    ['an unknown ELF class', Buffer.from([0x7f, 0x45, 0x4c, 0x46, 3, 1]), 'is not a little-endian 32 or 64-bit one.'],
    ['a runtime without the section', syntheticElf([{ name: '.text', size: 8 }]).file, 'has no .upd_info section.'],
    ['a section too small for the text', syntheticElf([{ name: '.upd_info', size: INFORMATION.length }]).file, `does not fit the ${INFORMATION.length} bytes of .upd_info.`],
  ])('should fail on %s', async (_, bytes, message) => {
    const { deps, steps } = createDependencies(bytes);

    await expect(prepareAppImageUpdates(appImageEvent(), deps)).rejects.toThrow(message);
    expect(steps).toEqual([]);
  });
});
