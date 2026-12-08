import type { ISpeechDownloaderPort, SpeechDownloadOptions } from '../ports/speech-downloader.port.js';


/** Reports progress in halves; `onDownload` stands for the file being written. */
export class StubSpeechDownloader implements ISpeechDownloaderPort {
  readonly downloads: { url: string; partPath: string }[] = [];
  /** Runs inside each download, after it starts: a spec makes it wait on the signal, fail or write what the file holds. */
  onDownload?: (url: string, partPath: string, signal: AbortSignal) => Promise<void> | void;

  async download(url: string, partPath: string, { signal, onProgress }: SpeechDownloadOptions): Promise<void> {
    this.downloads.push({ url, partPath });
    onProgress(5, 10);
    await this.onDownload?.(url, partPath, signal);
    onProgress(10, 10);
  }
}
