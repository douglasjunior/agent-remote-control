import { Transform, type TransformCallback } from 'node:stream';

import { insertPageScript, PAGE_SCRIPT_SEARCH_BYTES } from '../utils/preview-page-script.util.js';


/**
 * Puts the page script's tag in a document as it streams by: only its beginning is held, until the place of the tag is
 * known or `PAGE_SCRIPT_SEARCH_BYTES` were read, and everything after passes as it arrives.
 */
export class PreviewPageScriptTransform extends Transform {
  private held: Buffer = Buffer.alloc(0);
  private inserted = false;

  override _transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback): void {
    if (this.inserted) {
      callback(null, chunk);
      return;
    }
    this.held = Buffer.concat([this.held, chunk]);
    this.release(this.held.length >= PAGE_SCRIPT_SEARCH_BYTES);
    callback();
  }

  override _flush(callback: TransformCallback): void {
    if (!this.inserted) {
      this.release(true);
    }
    callback();
  }

  private release(complete: boolean): void {
    const document = insertPageScript(this.held, complete);
    if (document !== undefined) {
      this.inserted = true;
      this.held = Buffer.alloc(0);
      this.push(document);
    }
  }
}
