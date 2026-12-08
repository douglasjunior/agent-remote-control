import { UPLOAD_CHUNK_BYTES } from '@agent-remote-control/protocol/limits';

import { FakeClientConnection } from '../testing/fake-client-connection.js';
import { FakeWorkspaceUpload } from '../testing/fake-workspace-upload.js';
import { createUploadLimits } from '../testing/upload-limits.fixture.js';

import { MAX_CONCURRENT_UPLOADS, UPLOAD_IDLE_TIMEOUT_MS, WebUploadSessionsService } from './web-upload-sessions.service.js';


const base64 = (text: string) => Buffer.from(text).toString('base64');
const MAX_BYTES = 2 * 1024 * 1024;

function setup() {
  const files = new FakeWorkspaceUpload();
  const { limits, settings } = createUploadLimits({ WEB_UPLOAD_MAX_MB: 2 });
  const service = new WebUploadSessionsService(files, limits);
  const connection = new FakeClientConnection('c1');
  const start = (uploadId = 'u1', size = 11, name = 'notes.txt') =>
    service.start(connection, { uploadId, conversationId: 'web-1', name, size });
  const last = () => connection.sent.at(-1);
  return { files, service, connection, start, last, settings };
}

describe('WebUploadSessionsService', () => {
  afterEach(() => {
    rs.useRealTimers();
  });

  it('should open a writer in the conversation upload directory and answers upload.ready', async () => {
    const { start, files, last } = setup();

    await start();

    expect(files.writers[0]).toMatchObject({ directory: '.arc-uploads/web-1', name: 'notes.txt' });
    expect(last()).toEqual({ type: 'upload.ready', uploadId: 'u1' });
  });

  it('should assemble ordered chunks, acknowledges each one and answers upload.done with the stored path', async () => {
    const { service, connection, start, files } = setup();
    await start();

    await service.chunk(connection, { uploadId: 'u1', index: 0, dataBase64: base64('hello ') });
    await service.chunk(connection, { uploadId: 'u1', index: 1, dataBase64: base64('world') });
    await service.finish(connection, 'u1');

    expect(connection.sent.slice(1)).toEqual([
      { type: 'upload.ack', uploadId: 'u1', index: 0 },
      { type: 'upload.ack', uploadId: 'u1', index: 1 },
      { type: 'upload.done', uploadId: 'u1', attachment: { path: '.arc-uploads/web-1/notes.txt', name: 'notes.txt' } },
    ]);
    expect(files.writers[0].text).toBe('hello world');
    expect(files.writers[0].committed).toBe(true);
  });

  it('should accept an empty file', async () => {
    const { service, connection, start, last } = setup();
    await start('u1', 0);

    await service.finish(connection, 'u1');

    expect(last()).toMatchObject({ type: 'upload.done' });
  });

  it('should refuse a file above the limit of the settings as they are when it starts', async () => {
    const { start, last, files, settings } = setup();

    await start('u1', MAX_BYTES + 1);

    expect(last()).toMatchObject({ type: 'upload.failed', uploadId: 'u1', reason: 'File is larger than 2 MB' });
    expect(files.writers).toHaveLength(0);

    settings.set('WEB_UPLOAD_MAX_MB', 3);
    await start('u2', MAX_BYTES + 1);

    expect(last()).toEqual({ type: 'upload.ready', uploadId: 'u2' });
  });

  it('should refuse an id that is already in use without touching the running upload', async () => {
    const { start, last, files } = setup();
    await start();

    await start();

    expect(last()).toMatchObject({ type: 'upload.failed', uploadId: 'u1', reason: 'Upload id already in use' });
    expect(files.writers[0].aborted).toBe(false);
  });

  it('should limit the uploads in progress per connection, not per server', async () => {
    const { service, connection, start, last } = setup();
    for (let index = 0; index < MAX_CONCURRENT_UPLOADS; index += 1) {
      await start(`u${index}`);
    }

    await start('extra');
    expect(last()).toMatchObject({ type: 'upload.failed', uploadId: 'extra', reason: 'Too many uploads in progress' });

    const other = new FakeClientConnection('c2');
    await service.start(other, { uploadId: 'extra', conversationId: 'web-1', name: 'a', size: 1 });
    expect(other.sent.at(-1)).toEqual({ type: 'upload.ready', uploadId: 'extra' });
    expect(connection.sent.at(-1)).toMatchObject({ reason: 'Too many uploads in progress' });
  });

  it('should discard the upload on a chunk that arrives out of order', async () => {
    const { service, connection, start, files, last } = setup();
    await start();

    await service.chunk(connection, { uploadId: 'u1', index: 1, dataBase64: base64('x') });

    expect(last()).toMatchObject({ type: 'upload.failed', uploadId: 'u1', reason: 'Chunk out of order' });
    expect(files.writers[0].aborted).toBe(true);
  });

  it('should discard the upload on a chunk that goes past the announced size', async () => {
    const { service, connection, start, files, last } = setup();
    await start('u1', 11);

    await service.chunk(connection, { uploadId: 'u1', index: 0, dataBase64: base64('x'.repeat(12)) });

    expect(last()).toMatchObject({ type: 'upload.failed', uploadId: 'u1', reason: 'Chunk exceeds the announced size' });
    expect(files.writers[0].aborted).toBe(true);
  });

  it('should discard the upload on a chunk above the chunk limit', async () => {
    const { service, connection, start, last } = setup();
    await start('u1', MAX_BYTES);

    await service.chunk(connection, { uploadId: 'u1', index: 0, dataBase64: base64('x'.repeat(UPLOAD_CHUNK_BYTES + 1)) });

    expect(last()).toMatchObject({ type: 'upload.failed', uploadId: 'u1', reason: 'Chunk exceeds the announced size' });
  });

  it('should refuse to finish an incomplete file and discard it', async () => {
    const { service, connection, start, files, last } = setup();
    await start();
    await service.chunk(connection, { uploadId: 'u1', index: 0, dataBase64: base64('short') });

    await service.finish(connection, 'u1');

    expect(last()).toMatchObject({ type: 'upload.failed', uploadId: 'u1', reason: 'File is incomplete' });
    expect(files.writers[0].aborted).toBe(true);
    expect(files.writers[0].committed).toBe(false);
  });

  it('should answer upload.failed for an unknown upload', async () => {
    const { service, connection, last } = setup();

    await service.chunk(connection, { uploadId: 'ghost', index: 0, dataBase64: '' });
    expect(last()).toMatchObject({ type: 'upload.failed', uploadId: 'ghost', reason: 'Unknown upload' });

    await service.finish(connection, 'ghost');
    expect(last()).toMatchObject({ type: 'upload.failed', uploadId: 'ghost', reason: 'Unknown upload' });
  });

  it('should report a write failure and discard the upload', async () => {
    const { service, connection, start, files, last } = setup();
    await start();
    rs.spyOn(files.writers[0], 'append').mockRejectedValueOnce(new Error('disk full'));

    await service.chunk(connection, { uploadId: 'u1', index: 0, dataBase64: base64('data') });

    expect(last()).toMatchObject({ type: 'upload.failed', uploadId: 'u1', reason: 'disk full' });
    expect(files.writers[0].aborted).toBe(true);
  });

  it('should report a failure that carries no message', async () => {
    const { service, connection, start, files, last } = setup();
    await start();
    rs.spyOn(files.writers[0], 'append').mockRejectedValueOnce('boom');

    await service.chunk(connection, { uploadId: 'u1', index: 0, dataBase64: base64('data') });

    expect(last()).toMatchObject({ type: 'upload.failed', uploadId: 'u1', reason: 'Upload failed' });
  });

  it('should discard the partial file on abort, and ignore an unknown id', async () => {
    const { service, connection, start, files } = setup();
    await start();

    await service.abort('c1', 'ghost');
    await service.abort(connection.id, 'u1');

    expect(files.writers[0].aborted).toBe(true);
  });

  it('should drop every upload of a connection that went away and keep the others', async () => {
    const { service, start, files } = setup();
    await start('u1');
    const other = new FakeClientConnection('c2');
    await service.start(other, { uploadId: 'u9', conversationId: 'web-1', name: 'b', size: 1 });

    await service.releaseConnection('c1');

    expect(files.writers.map(writer => writer.aborted)).toEqual([true, false]);
  });

  it('should fail an upload that stays silent, and keep one that keeps sending', async () => {
    rs.useFakeTimers();
    const { service, connection, start, files, last } = setup();
    await start('u1', 100);
    await rs.advanceTimersByTimeAsync(UPLOAD_IDLE_TIMEOUT_MS - 1);
    await service.chunk(connection, { uploadId: 'u1', index: 0, dataBase64: base64('x') });

    await rs.advanceTimersByTimeAsync(UPLOAD_IDLE_TIMEOUT_MS - 1);
    expect(files.writers[0].aborted).toBe(false);

    await rs.advanceTimersByTimeAsync(1);
    expect(files.writers[0].aborted).toBe(true);
    expect(last()).toMatchObject({ type: 'upload.failed', uploadId: 'u1', reason: 'Upload timed out' });
  });

  it('should not time out an upload that finished', async () => {
    rs.useFakeTimers();
    const { service, connection, start, files } = setup();
    await start('u1', 0);
    await service.finish(connection, 'u1');

    await rs.advanceTimersByTimeAsync(UPLOAD_IDLE_TIMEOUT_MS * 2);

    expect(files.writers[0].aborted).toBe(false);
  });
});
