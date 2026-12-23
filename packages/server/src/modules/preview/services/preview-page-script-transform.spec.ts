import { PREVIEW_PAGE_SCRIPT_PATH } from '@agent-remote-control/protocol/preview';

import { PAGE_SCRIPT_SEARCH_BYTES } from '../utils/preview-page-script.util.js';

import { PreviewPageScriptTransform } from './preview-page-script-transform.js';


const TAG = `<script src="${PREVIEW_PAGE_SCRIPT_PATH}"></script>`;

describe('PreviewPageScriptTransform', () => {
  function start() {
    const transform = new PreviewPageScriptTransform();
    const output: Buffer[] = [];
    transform.on('data', chunk => output.push(chunk));
    const ended = new Promise<void>(resolve => transform.once('end', resolve));
    return {
      write: (chunk: Buffer | string) => transform.write(chunk),
      read: () => Buffer.concat(output),
      end: async () => {
        transform.end();
        await ended;
        return Buffer.concat(output);
      },
    };
  }

  it('should find a tag cut by the chunks and keep the bytes of characters cut by them', async () => {
    const document = Buffer.from('<!doctype html><html><head><title>ação 🚀</title></head></html>');
    const stream = start();

    for (const byte of document) {
      stream.write(Buffer.from([byte]));
    }

    expect((await stream.end()).toString('utf8')).toBe(document.toString('utf8').replace('<head>', `<head>${TAG}`));
  });

  it('should pass the document on as soon as the place is known', () => {
    const stream = start();

    stream.write('<head>');
    stream.write('<body>');

    expect(stream.read().toString()).toBe(`<head>${TAG}<body>`);
  });

  it('should hold no more than the search limit', () => {
    const comment = `<!--${'x'.repeat(PAGE_SCRIPT_SEARCH_BYTES)}`;
    const stream = start();

    stream.write(comment);

    expect(stream.read().toString()).toBe(TAG + comment);
  });

  it('should put the tag in a document that ends before the place is known', async () => {
    const stream = start();
    stream.write('<!doctype html>');

    expect((await stream.end()).toString()).toBe(`<!doctype html>${TAG}`);
  });
});
