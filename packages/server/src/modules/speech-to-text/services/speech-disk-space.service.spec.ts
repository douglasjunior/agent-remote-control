import { beforeEach, describe, expect, it } from '@rstest/core';

import { dataDirectoryAt } from '../../paths/testing/fixed-directories.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { StubFileSystem } from '../../storage/testing/stub-file-system.port.js';
import type { SpeechDownload } from '../models/speech-install.model.js';
import { speechCatalogOf } from '../testing/speech-catalog.fixture.js';
import { StubSpeechFiles } from '../testing/stub-speech-files.js';

import { SpeechDiskSpaceService } from './speech-disk-space.service.js';
import { SpeechPartsService } from './speech-parts.service.js';


const MB = 1024 * 1024;
const MARGIN = 100 * MB;
const TOOLS: SpeechDownload = { part: 'tools', bytes: 1000, downloadPath: '/data/speech/downloads/tools.part', directory: '/data/speech', unpacked: true };
const MODEL: SpeechDownload = { part: 'model', bytes: 300, downloadPath: '/data/models/ggml-small.bin.part', directory: '/data/models', unpacked: false };

describe('SpeechDiskSpaceService', () => {
  let files: StubSpeechFiles;
  let diskSpace: SpeechDiskSpaceService;

  beforeEach(() => {
    files = new StubSpeechFiles();
    const parts = new SpeechPartsService(files, new StubFileSystem(), new StubRuntimeSettings({ STT_MODEL: 'small' }), dataDirectoryAt('/data'), speechCatalogOf());
    diskSpace = new SpeechDiskSpaceService(parts, files);
  });

  it('should create the speech and models folders, whose volumes it measures', async () => {
    await diskSpace.ensureRoom([]);

    expect(files.directories).toEqual(['/data/speech', '/data/models']);
  });

  it('should ask for an archive twice, the model once and the margin, on a shared volume', async () => {
    files.free = MARGIN + 2000 + 300;
    await expect(diskSpace.ensureRoom([TOOLS, MODEL])).resolves.toBeUndefined();

    files.free -= 1;
    await expect(diskSpace.ensureRoom([TOOLS, MODEL])).rejects.toThrow(/^There is not enough free disk space: about 101 MB are needed\.$/);
  });

  it('should leave out what the part files already hold, up to the size of the part', async () => {
    files.sizes.set(MODEL.downloadPath, 200);
    files.sizes.set(TOOLS.downloadPath, 5000);
    files.free = MARGIN + 1000 + 100;

    await expect(diskSpace.ensureRoom([TOOLS, MODEL])).resolves.toBeUndefined();

    files.free -= 1;
    await expect(diskSpace.ensureRoom([TOOLS, MODEL])).rejects.toThrow('not enough free disk space');
  });

  it('should check the speech folder and the models folder on their own volumes', async () => {
    files.volumes.set('/data/models', '2');
    files.frees.set('/data/models', MARGIN + 300 - 1);

    await expect(diskSpace.ensureRoom([TOOLS, MODEL])).rejects.toThrow('not enough free disk space');

    files.frees.set('/data/models', MARGIN + 300);
    files.frees.set('/data/speech', MARGIN + 2000 - 1);
    await expect(diskSpace.ensureRoom([TOOLS, MODEL])).rejects.toThrow('not enough free disk space');

    files.frees.set('/data/speech', MARGIN + 2000);
    await expect(diskSpace.ensureRoom([TOOLS, MODEL])).resolves.toBeUndefined();
  });

  it('should count an unpacked download twice in its own folder', async () => {
    const encoder: SpeechDownload = { part: 'encoder', bytes: 60, downloadPath: '/data/models/encoder.zip.part', directory: '/data/models', unpacked: true };
    files.volumes.set('/data/models', '2');
    files.frees.set('/data/models', MARGIN + 120);

    await expect(diskSpace.ensureRoom([encoder])).resolves.toBeUndefined();

    files.frees.set('/data/models', MARGIN + 120 - 1);
    await expect(diskSpace.ensureRoom([encoder])).rejects.toThrow('not enough free disk space');
  });
});
