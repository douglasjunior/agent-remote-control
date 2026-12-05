import { Injectable } from '@nestjs/common';
import { createWriteStream } from 'node:fs';
import { readFile, rm, stat, writeFile } from 'node:fs/promises';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';

import { SpeechSetupError } from '../models/speech-setup.error.js';
import type { ISpeechDownloaderPort, SpeechDownloadOptions } from '../ports/speech-downloader.port.js';


const UNREACHABLE = 'ARC could not reach the download server. Check the internet connection and try again.';
const INSECURE = 'The download server pointed to an address that is not secure, so nothing was downloaded.';

const MAX_REDIRECTS = 5;

type Opened = { readonly response: Response; readonly controller: AbortController; readonly release: () => void };

/**
 * Downloads with Node's `fetch`, following the redirects to the CDN that serves the large files by hand so that every
 * address, the first and the ones it redirects to, is checked.
 */
@Injectable()
export class HttpSpeechDownloaderAdapter implements ISpeechDownloaderPort {
  /** The server must send its headers within this time. */
  protected readonly headersTimeoutMs: number = 30_000;
  /** A body that sends nothing for this long has stalled. */
  protected readonly idleTimeoutMs: number = 30_000;

  async checksumOf(url: string, signal: AbortSignal): Promise<string> {
    const { response, release } = await this.open(url, { method: 'HEAD' }, signal, false);
    release();
    const checksum = response.headers.get('x-linked-etag')?.replace(/^W\//, '').replaceAll('"', '').toLowerCase();
    if (!checksum || !/^[0-9a-f]{64}$/.test(checksum)) {
      throw new SpeechSetupError('The download server did not say how to verify the file, so it was not downloaded.');
    }
    return checksum;
  }

  async download(url: string, partPath: string, { signal, onProgress }: SpeechDownloadOptions): Promise<void> {
    const etagPath = `${partPath}.etag`;
    const have = await stat(partPath).then(file => file.size, () => 0);
    const etag = have > 0 ? await readFile(etagPath, 'utf8').catch(() => '') : '';
    const headers: Record<string, string> = have > 0 && etag ? { range: `bytes=${have}-`, 'if-range': etag } : {};
    const { response, controller, release } = await this.open(url, { headers }, signal, true);
    try {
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
      const fresh = response.headers.get('etag') ?? '';
      if (!resumed) {
        await (fresh && !fresh.startsWith('W/') ? writeFile(etagPath, fresh) : rm(etagPath, { force: true }));
      }
      let received = offset;
      const arm = () => setTimeout(() => controller.abort(), this.idleTimeoutMs);
      let idle = arm();
      const counter = new Transform({
        transform(chunk: Buffer, _encoding, done) {
          clearTimeout(idle);
          idle = arm();
          received += chunk.length;
          onProgress(received, total);
          done(null, chunk);
        },
      });
      try {
        await pipeline(
          Readable.fromWeb(response.body as NodeReadableStream),
          counter,
          createWriteStream(partPath, { flags: resumed ? 'a' : 'w' }),
          { signal: controller.signal },
        );
      } catch (error) {
        throw signal.aborted ? error : new SpeechSetupError(UNREACHABLE);
      } finally {
        clearTimeout(idle);
      }
      await rm(etagPath, { force: true });
    } finally {
      release();
    }
  }

  /** Whether a URL may be requested; only `https` carries a download. */
  protected allows(url: URL): boolean {
    return url.protocol === 'https:';
  }

  /**
   * Requests the URL and, with `follow`, the addresses it redirects to. The controller aborts the body too, so a stalled
   * transfer can be cut; the timer covers only the wait for the headers.
   */
  private async open(url: string, init: RequestInit, signal: AbortSignal, follow: boolean): Promise<Opened> {
    const controller = new AbortController();
    const stop = () => controller.abort();
    signal.addEventListener('abort', stop, { once: true });
    const release = () => signal.removeEventListener('abort', stop);
    if (signal.aborted) {
      stop();
    }
    const timer = setTimeout(stop, this.headersTimeoutMs);
    try {
      let current = new URL(url);
      for (let hops = 0; ; hops++) {
        if (!this.allows(current)) {
          throw new SpeechSetupError(INSECURE);
        }
        const response = await fetch(current, { ...init, redirect: 'manual', signal: controller.signal });
        const location = response.headers.get('location');
        if (!follow || response.status < 300 || response.status >= 400 || !location) {
          return { response, controller, release };
        }
        await response.body?.cancel();
        if (hops >= MAX_REDIRECTS) {
          throw new SpeechSetupError(UNREACHABLE);
        }
        current = new URL(location, current);
      }
    } catch (error) {
      release();
      throw signal.aborted || error instanceof SpeechSetupError ? error : new SpeechSetupError(UNREACHABLE);
    } finally {
      clearTimeout(timer);
    }
  }
}
