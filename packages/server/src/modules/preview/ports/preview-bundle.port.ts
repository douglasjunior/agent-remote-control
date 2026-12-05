export type PreviewBundleFile = {
  readonly bytes: Uint8Array;
  readonly contentType: string;
  /** Changes whenever the file does. */
  readonly etag: string;
};

/** The files a build wrote, which a bundled preview serves. */
export interface IPreviewBundlePort {
  /** Whether the directory holds the page a bundled preview opens (`index.html`). */
  hasEntry(directory: string): Promise<boolean>;
  /** The file at the URL path inside the directory (`/` is its `index.html`); `null` when there is none or the path leaves the directory. */
  read(directory: string, urlPath: string): Promise<PreviewBundleFile | null>;
}

export const IPreviewBundlePort = Symbol('IPreviewBundlePort');
