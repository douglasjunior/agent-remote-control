import { Injectable } from '@nestjs/common';
import { createWriteStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';

import { SpeechSetupError } from '../models/speech-setup.error.js';
import type { ISpeechDownloaderPort, SpeechDownloadOptions } from '../ports/speech-downloader.port.js';


const UNREACHABLE = 'ARC could not reach the download server. Check the internet connection and try again.';

/** Downloads with Node's `fetch`, which follows redirects to the CDN that serves the large files. */
@Injectable()
export class HttpSpeechDownloaderAdapter implements ISpeechDownloaderPort {
  async checksumOf(url: string, signal: AbortSignal): Promise<string> {
    const response = await this.fetchOrExplain(url, { method: 'HEAD', redirect: 'manual', signal });
    const checksum = response.headers.get('x-linked-etag')?.replace(/^W\//, '').replaceAll('"', '').toLowerCase();
    if (!checksum || !/^[0-9a-f]{64}$/.test(checksum)) {
      throw new SpeechSetupError('The download server did not say how to verify the file, so it was not downloaded.');
    }
    return checksum;
  }

  async download(url: string, partPath: string, { signal, onProgress }: SpeechDownloadOptions): Promise<void> {
    const have = await stat(partPath).then(file => file.size, () => 0);
    const response = await this.fetchOrExplain(url, { headers: have > 0 ? { range: `bytes=${have}-` } : {}, signal });
    if (response.status === 416) {
      onProgress(have, have);
      return;
    }
    if (!response.ok || !response.body) {
      throw new SpeechSetupError(`The download server refused the file (answer ${response.status}).`);
    }
    const resumed = response.status === 206;
    const offset = resumed ? have : 0;
    const length = Number(response.headers.get('content-length')) || 0;
    const total = length > 0 ? offset + length : 0;
    let received = offset;
    const counter = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        received += chunk.length;
        onProgress(received, total);
        done(null, chunk);
      },
    });
    try {
      await pipeline(Readable.fromWeb(response.body as NodeReadableStream), counter, createWriteStream(partPath, { flags: resumed ? 'a' : 'w' }), { signal });
    } catch (error) {
      throw signal.aborted ? error : new SpeechSetupError(UNREACHABLE);
    }
  }

  private async fetchOrExplain(url: string, init: RequestInit & { signal: AbortSignal }): Promise<Response> {
    try {
      return await fetch(url, init);
    } catch (error) {
      throw init.signal.aborted ? error : new SpeechSetupError(UNREACHABLE);
    }
  }
}
