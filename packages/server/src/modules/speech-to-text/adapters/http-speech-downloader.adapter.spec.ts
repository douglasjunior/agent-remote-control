import { afterEach, beforeEach, describe, expect, it } from '@rstest/core';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { SpeechSetupError } from '../models/speech-setup.error.js';

import { HttpSpeechDownloaderAdapter } from './http-speech-downloader.adapter.js';


const CONTENT = 'abcdefghij';
const SHA = 'a'.repeat(64);

describe('HttpSpeechDownloaderAdapter', () => {
  let server: Server;
  let root: string;
  let base: string;
  let handler: (request: IncomingMessage, response: ServerResponse) => void;
  const adapter = new HttpSpeechDownloaderAdapter();
  const signal = () => new AbortController().signal;

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'arc-speech-download-'));
    handler = (request, response) => {
      const range = /^bytes=(\d+)-$/.exec(request.headers.range ?? '');
      if (range) {
        const start = Number(range[1]);
        if (start >= CONTENT.length) {
          response.writeHead(416).end();
          return;
        }
        response.writeHead(206, { 'content-length': CONTENT.length - start }).end(CONTENT.slice(start));
        return;
      }
      response.writeHead(200, { 'content-length': CONTENT.length }).end(CONTENT);
    };
    server = createServer((request, response) => handler(request, response));
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    rmSync(root, { recursive: true, force: true });
  });

  describe('checksumOf', () => {
    it('should read the SHA-256 of an LFS file from x-linked-etag, without following the redirect', async () => {
      handler = (_request, response) => {
        response.writeHead(302, { location: `${base}/cdn`, 'x-linked-etag': `"${SHA.toUpperCase()}"` }).end();
      };

      await expect(adapter.checksumOf(`${base}/file.bin`, signal())).resolves.toBe(SHA);
    });

    it('should accept a weak etag mark', async () => {
      handler = (_request, response) => {
        response.writeHead(302, { 'x-linked-etag': `W/"${SHA}"` }).end();
      };

      await expect(adapter.checksumOf(`${base}/file.bin`, signal())).resolves.toBe(SHA);
    });

    it.each([undefined, 'not-a-sha'])('should refuse an answer whose x-linked-etag is %s', async (etag) => {
      handler = (_request, response) => {
        response.writeHead(200, etag ? { 'x-linked-etag': etag } : {}).end();
      };

      await expect(adapter.checksumOf(`${base}/file.bin`, signal())).rejects.toBeInstanceOf(SpeechSetupError);
    });

    it('should say the server cannot be reached when the request fails, and rethrow a cancellation', async () => {
      await expect(adapter.checksumOf('http://127.0.0.1:1/file.bin', signal())).rejects.toThrow('could not reach the download server');

      const controller = new AbortController();
      controller.abort();
      await expect(adapter.checksumOf(`${base}/file.bin`, controller.signal)).rejects.not.toBeInstanceOf(SpeechSetupError);
    });
  });

  describe('download', () => {
    it('should write the file and report the bytes received against the size', async () => {
      const progress: [number, number][] = [];

      await adapter.download(`${base}/file.bin`, join(root, 'file.part'), { signal: signal(), onProgress: (received, total) => progress.push([received, total]) });

      expect(readFileSync(join(root, 'file.part'), 'utf8')).toBe(CONTENT);
      expect(progress.at(-1)).toEqual([10, 10]);
    });

    it('should continue a partial file with a Range request', async () => {
      writeFileSync(join(root, 'file.part'), 'abcd');
      const progress: [number, number][] = [];

      await adapter.download(`${base}/file.bin`, join(root, 'file.part'), { signal: signal(), onProgress: (received, total) => progress.push([received, total]) });

      expect(readFileSync(join(root, 'file.part'), 'utf8')).toBe(CONTENT);
      expect(progress.at(-1)).toEqual([10, 10]);
    });

    it('should start over when the server ignores the Range request', async () => {
      handler = (_request, response) => {
        response.writeHead(200).end(CONTENT);
      };
      writeFileSync(join(root, 'file.part'), 'zzzz');
      const progress: [number, number][] = [];

      await adapter.download(`${base}/file.bin`, join(root, 'file.part'), { signal: signal(), onProgress: (received, total) => progress.push([received, total]) });

      expect(readFileSync(join(root, 'file.part'), 'utf8')).toBe(CONTENT);
      expect(progress.every(([, total]) => total === 0)).toBe(true);
    });

    it('should leave a part that is already whole as it is', async () => {
      writeFileSync(join(root, 'file.part'), CONTENT);
      const progress: [number, number][] = [];

      await adapter.download(`${base}/file.bin`, join(root, 'file.part'), { signal: signal(), onProgress: (received, total) => progress.push([received, total]) });

      expect(readFileSync(join(root, 'file.part'), 'utf8')).toBe(CONTENT);
      expect(progress).toEqual([[10, 10]]);
    });

    it('should refuse an answer that is an error', async () => {
      handler = (_request, response) => {
        response.writeHead(404).end();
      };

      await expect(adapter.download(`${base}/file.bin`, join(root, 'file.part'), { signal: signal(), onProgress: () => undefined }))
        .rejects.toThrow('refused the file (answer 404)');
    });

    it('should say the server cannot be reached when the connection drops, and rethrow a cancellation', async () => {
      handler = (_request, response) => {
        response.writeHead(200, { 'content-length': 100 });
        response.write('abc', () => response.destroy());
      };

      await expect(adapter.download(`${base}/file.bin`, join(root, 'file.part'), { signal: signal(), onProgress: () => undefined }))
        .rejects.toThrow('could not reach the download server');

      handler = (_request, response) => {
        response.writeHead(200, { 'content-length': 100 });
        response.write('abc');
      };
      const controller = new AbortController();
      const download = adapter.download(`${base}/file.bin`, join(root, 'other.part'), {
        signal: controller.signal,
        onProgress: () => controller.abort(),
      });
      await expect(download).rejects.not.toBeInstanceOf(SpeechSetupError);
    });
  });
});
