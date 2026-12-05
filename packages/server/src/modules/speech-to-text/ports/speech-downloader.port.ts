export type SpeechDownloadOptions = {
  readonly signal: AbortSignal;
  /** Bytes on disk so far, and the size of the whole file (`0` when the server did not say). */
  readonly onProgress: (received: number, total: number) => void;
};

export interface ISpeechDownloaderPort {
  /**
   * The SHA-256 Hugging Face announces for an LFS file in the `x-linked-etag` header of its `resolve` URL, in lowercase
   * hexadecimal. Rejects with a `SpeechSetupError` when there is none.
   */
  checksumOf(url: string, signal: AbortSignal): Promise<string>;
  /**
   * Writes the file at `url` to `partPath`, continuing what an earlier attempt left there with a `Range` request.
   * Rejects with a `SpeechSetupError` when the server cannot be reached or refuses.
   */
  download(url: string, partPath: string, options: SpeechDownloadOptions): Promise<void>;
}

export const ISpeechDownloaderPort = Symbol('ISpeechDownloaderPort');
