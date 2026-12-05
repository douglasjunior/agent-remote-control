import type { ISpeechDownloaderPort, SpeechDownloadOptions } from '../ports/speech-downloader.port.js';


/** Serves programmed checksums and reports progress in halves; `onDownload` stands for the file being written. */
export class StubSpeechDownloader implements ISpeechDownloaderPort {
  /** Checksum by URL. */
  checksums: Record<string, string> = {};
  readonly downloads: { url: string; partPath: string }[] = [];
  /** Runs inside each download, after it starts: a spec makes it wait on the signal, fail or write what the file holds. */
  onDownload?: (url: string, partPath: string, signal: AbortSignal) => Promise<void> | void;

  async checksumOf(url: string): Promise<string> {
    return this.checksums[url]!;
  }

  async download(url: string, partPath: string, { signal, onProgress }: SpeechDownloadOptions): Promise<void> {
    this.downloads.push({ url, partPath });
    onProgress(5, 10);
    await this.onDownload?.(url, partPath, signal);
    onProgress(10, 10);
  }
}
