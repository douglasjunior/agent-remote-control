import { createECDH } from 'node:crypto';
import { join } from 'node:path';

import { dataDirectoryAt } from '../../paths/testing/fixed-directories.js';
import { InMemoryLockedFilesFake } from '../../storage/testing/in-memory-locked-files.fake.js';

import { VapidKeysService } from './vapid-keys.service.js';


const FILE = join('/data', 'push', 'vapid.json');

describe('VapidKeysService', () => {
  let files: InMemoryLockedFilesFake;

  beforeEach(() => {
    files = new InMemoryLockedFilesFake();
  });

  const serviceOver = () => new VapidKeysService(dataDirectoryAt('/data'), files);

  it('should create a P-256 key pair once and keep it in DATA_DIR/push/vapid.json', async () => {
    const keys = await serviceOver().keys();

    expect(Buffer.from(keys.publicKey, 'base64url')).toHaveLength(65);
    expect(Buffer.from(keys.publicKey, 'base64url')[0]).toBe(0x04);
    expect(JSON.parse(files.contents.get(FILE)!)).toEqual(keys);
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(Buffer.from(keys.privateKey, 'base64url'));
    expect(ecdh.getPublicKey().toString('base64url')).toBe(keys.publicKey);
  });

  it('should hand out the same pair to a later process', async () => {
    const first = await serviceOver().keys();

    await expect(serviceOver().keys()).resolves.toEqual(first);
    await expect(serviceOver().keys()).resolves.toEqual(first);
  });

  it('should load the keys of one service once', async () => {
    const service = serviceOver();

    expect(await service.keys()).toBe(await service.keys());
  });

  it('should create a new pair over a file that is not a key pair', async () => {
    files.contents.set(FILE, '{"publicKey":""}');

    const keys = await serviceOver().keys();

    expect(keys.publicKey).not.toBe('');
    expect(JSON.parse(files.contents.get(FILE)!)).toEqual(keys);
  });
});
