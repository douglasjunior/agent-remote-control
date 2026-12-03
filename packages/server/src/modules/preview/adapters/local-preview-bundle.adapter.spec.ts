import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { LocalPreviewBundleAdapter } from './local-preview-bundle.adapter.js';


describe('LocalPreviewBundleAdapter', () => {
  let root: string;
  let dist: string;
  const adapter = new LocalPreviewBundleAdapter();

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'arc-bundle-'));
    dist = join(root, 'dist');
    await mkdir(join(dist, 'assets'), { recursive: true });
    await writeFile(join(dist, 'index.html'), '<h1>Hi</h1>');
    await writeFile(join(dist, 'assets', 'app.js'), 'console.log(1)');
    await writeFile(join(dist, 'blob.bin'), 'x');
    await writeFile(join(root, 'secret.txt'), 'secret');
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('should tell whether the directory holds the entry page', async () => {
    await expect(adapter.hasEntry(dist)).resolves.toBe(true);
    await expect(adapter.hasEntry(join(root, 'missing'))).resolves.toBe(false);
  });

  it('should serve the entry page for the root and for a folder path', async () => {
    const page = await adapter.read(dist, '/');
    const same = await adapter.read(dist, '/?x=1');

    expect(Buffer.from(page!.bytes).toString()).toBe('<h1>Hi</h1>');
    expect(page!.contentType).toBe('text/html; charset=utf-8');
    expect(same!.etag).toBe(page!.etag);
  });

  it('should serve a file with its type, and an unknown type as bytes', async () => {
    expect((await adapter.read(dist, '/assets/app.js'))!.contentType).toBe('text/javascript; charset=utf-8');
    expect((await adapter.read(dist, '/blob.bin'))!.contentType).toBe('application/octet-stream');
  });

  it('should find nothing for a missing file or a directory without an index', async () => {
    await expect(adapter.read(dist, '/nope.js')).resolves.toBeNull();
    await expect(adapter.read(dist, '/assets/')).resolves.toBeNull();
    await expect(adapter.read(dist, '/assets')).resolves.toBeNull();
  });

  it('should not leave the directory', async () => {
    await expect(adapter.read(dist, '/../secret.txt')).resolves.toBeNull();
    await expect(adapter.read(dist, '/%2e%2e/secret.txt')).resolves.toBeNull();
    await expect(adapter.read(dist, '/..%2fsecret.txt')).resolves.toBeNull();
    await expect(adapter.read(dist, '/%E0%A4%A')).resolves.toBeNull();
  });
});
