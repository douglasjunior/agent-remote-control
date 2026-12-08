import { basename, dirname } from 'node:path';


// The section of the AppImage runtime that AppImageUpdate, Gear Lever and AppManager read the update information from.
const UPDATE_INFORMATION_SECTION = '.upd_info';
const ELF_MAGIC = [0x7f, 0x45, 0x4c, 0x46];
const ELF_CLASS_32 = 1;
const ELF_CLASS_64 = 2;
const ELF_LITTLE_ENDIAN = 1;
// Offsets of the ELF header and of a section header fields, by class.
const ELF_LAYOUT = {
  [ELF_CLASS_32]: { headerSize: 52, sectionTable: 0x20, sectionHeaderSize: 0x2e, sectionCount: 0x30, namesSection: 0x32, sectionOffset: 16, sectionSize: 20 },
  [ELF_CLASS_64]: { headerSize: 64, sectionTable: 0x28, sectionHeaderSize: 0x3a, sectionCount: 0x3c, namesSection: 0x3e, sectionOffset: 24, sectionSize: 32 },
};

/**
 * The update information of the AppImage, in the `gh-releases-zsync` form
 * (https://github.com/AppImage/AppImageSpec/blob/master/draft.md#github-releases): the `.zsync` of the latest release
 * of the repository that electron-updater reads its feed from, named after `fileName`. The name has to be the same in
 * every release, so it cannot carry the version.
 *
 * The publish feed is the AppImage's own (`appImage.publish`), else the platform's (`linux.publish`), else the root one,
 * where a `null` stops the search: the precedence electron-builder applies, so the AppImage and electron-updater look in
 * the same repository.
 *
 * @param {{ publish?: unknown, linux?: { publish?: unknown } | null, appImage?: { publish?: unknown } | null }} config
 * @param {string} fileName
 * @param {string} version
 * @returns {string}
 */
export function appImageUpdateInformation(config, fileName, version) {
  if (fileName.includes(version)) {
    throw new Error(`The AppImage file name ${fileName} holds the version ${version}: the update information names one file for every release.`);
  }
  const { publish } = [config.appImage, config.linux, config].find(level => level?.publish !== undefined) ?? {};
  const feed = Array.isArray(publish) ? publish[0] : publish;
  if (feed?.provider !== 'github' || !feed.owner || !feed.repo) {
    throw new Error('The AppImage update information needs a GitHub publish feed with its owner and repo as the first one.');
  }
  return `gh-releases-zsync|${feed.owner}|${feed.repo}|latest|${fileName}.zsync`;
}

/**
 * The `artifactBuildCompleted` hook of electron-builder for the AppImage, which makes it updatable by AppImageUpdate and
 * the tools built on it without changing what electron-updater downloads:
 *
 * 1. Writes the update information into the `.upd_info` section of the runtime, in place.
 * 2. Replaces the block map electron-builder appended to the file (it covers the bytes before the write) with a new
 *    one, and puts its size and the new SHA-512 in `event.updateInfo`, which electron-builder writes into
 *    `latest-linux.yml` after this hook returns.
 * 3. Runs `zsyncmake` to write `<AppImage>.zsync` next to it, with the AppImage's file name as its URL, so the URL
 *    resolves within the release that holds both.
 *
 * Every other artifact is left alone.
 *
 * @typedef {{ size: number, sha512: string, blockMapSize?: number }} UpdateInfo
 *
 * @typedef {object} AppImageUpdatesDependencies
 * @property {(path: string, position: number, length: number) => Promise<Uint8Array>} read
 * @property {(path: string, position: number, bytes: Uint8Array) => Promise<void>} write
 * @property {(path: string, blockMapSize: number) => Promise<void>} removeEmbeddedBlockmap
 * @property {(path: string) => Promise<UpdateInfo>} appendBlockmap
 * @property {(command: string, args: string[], options: { cwd: string }) => Promise<void>} run
 * @property {(message: string) => void} log
 *
 * @param {{ file: string, target?: { name: string } | null, updateInfo?: UpdateInfo, packager: { config: Parameters<typeof appImageUpdateInformation>[0], appInfo: { version: string } } }} event
 * @param {AppImageUpdatesDependencies} deps
 */
export async function prepareAppImageUpdates(event, deps) {
  if (event.target?.name !== 'appImage') {
    return;
  }
  const { file } = event;
  const fileName = basename(file);
  const updateInformation = appImageUpdateInformation(event.packager.config, fileName, event.packager.appInfo.version);
  const blockMapSize = event.updateInfo?.blockMapSize;
  if (typeof blockMapSize !== 'number') {
    throw new Error(`electron-builder built ${fileName} without an embedded block map, which the AppImage update needs to replace.`);
  }
  const section = await updateInformationSection(file, updateInformation, deps);
  await deps.removeEmbeddedBlockmap(file, blockMapSize);
  await deps.write(file, section.offset, section.bytes);
  event.updateInfo = await deps.appendBlockmap(file);
  await deps.run('zsyncmake', ['-u', fileName, '-o', `${fileName}.zsync`, fileName], { cwd: dirname(file) });
  deps.log(`${fileName}: update information "${updateInformation}", ${fileName}.zsync written.`);
}

/**
 * Where the update information goes and the bytes that fill the section with it.
 *
 * @param {string} file
 * @param {string} updateInformation
 * @param {AppImageUpdatesDependencies} deps
 * @returns {Promise<{ offset: number, bytes: Uint8Array }>}
 */
async function updateInformationSection(file, updateInformation, deps) {
  const section = await findElfSection(file, UPDATE_INFORMATION_SECTION, deps);
  const text = new TextEncoder().encode(updateInformation);
  // The runtime reads the section as a NUL-terminated string.
  if (text.length >= section.size) {
    throw new Error(`The update information "${updateInformation}" does not fit the ${section.size} bytes of ${UPDATE_INFORMATION_SECTION}.`);
  }
  const bytes = new Uint8Array(section.size);
  bytes.set(text);
  return { offset: section.offset, bytes };
}

/**
 * The file offset and size of a section of a little-endian ELF file, 32 or 64 bits: the AppImage runtimes
 * electron-builder ships for x64, ia32, arm64 and armv7l.
 *
 * @param {string} file
 * @param {string} name
 * @param {AppImageUpdatesDependencies} deps
 * @returns {Promise<{ offset: number, size: number }>}
 */
async function findElfSection(file, name, deps) {
  const ident = view(await deps.read(file, 0, 6));
  if (ident.byteLength < 6 || ELF_MAGIC.some((byte, index) => ident.getUint8(index) !== byte)) {
    throw new Error(`${file} does not start with an ELF runtime.`);
  }
  const layout = ELF_LAYOUT[ident.getUint8(4)];
  if (!layout || ident.getUint8(5) !== ELF_LITTLE_ENDIAN) {
    throw new Error(`${file} has an ELF runtime that is not a little-endian 32 or 64-bit one.`);
  }
  const is64 = layout === ELF_LAYOUT[ELF_CLASS_64];
  /** @param {DataView} data @param {number} at */
  const address = (data, at) => is64 ? Number(data.getBigUint64(at, true)) : data.getUint32(at, true);

  const header = view(await deps.read(file, 0, layout.headerSize));
  const tableOffset = address(header, layout.sectionTable);
  const headerSize = header.getUint16(layout.sectionHeaderSize, true);
  const count = header.getUint16(layout.sectionCount, true);
  const namesIndex = header.getUint16(layout.namesSection, true);
  const table = view(await deps.read(file, tableOffset, headerSize * count));
  /** @param {number} index */
  const sectionAt = index => ({
    nameOffset: table.getUint32(index * headerSize, true),
    offset: address(table, index * headerSize + layout.sectionOffset),
    size: address(table, index * headerSize + layout.sectionSize),
  });

  const namesSection = sectionAt(namesIndex);
  const names = await deps.read(file, namesSection.offset, namesSection.size);
  const decoder = new TextDecoder();
  for (let index = 0; index < count; index++) {
    const section = sectionAt(index);
    const end = names.indexOf(0, section.nameOffset);
    if (decoder.decode(names.subarray(section.nameOffset, end)) === name) {
      return { offset: section.offset, size: section.size };
    }
  }
  throw new Error(`The AppImage runtime of ${file} has no ${name} section.`);
}

/** @param {Uint8Array} bytes */
function view(bytes) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
