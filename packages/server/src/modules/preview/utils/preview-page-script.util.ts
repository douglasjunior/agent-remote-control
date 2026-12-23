import { PREVIEW_PAGE_BACK_MESSAGE, PREVIEW_PAGE_SCRIPT_PATH } from '@agent-remote-control/protocol/preview';

import { isDocumentRequest } from './preview-restarting-page.util.js';


/**
 * The script served at `PREVIEW_PAGE_SCRIPT_PATH`. It reports the address of the page the app frames and goes back in
 * it on request. It removes its own tag before anything else, so an app that hydrates the whole document finds its own
 * markup. `canGoBack` comes from the Navigation API, which counts the entries of the frame alone: without it there is no
 * going back, since `history.back()` could take the app page back instead. It posts to any origin because the one of the
 * app page (a `file:` or `app:` page included) cannot be named from here, and the address is no secret to the framer.
 */
export const PREVIEW_PAGE_SCRIPT = `(function () {
  if (document.currentScript) {
    document.currentScript.remove();
  }
  if (parent === window || parent !== top) {
    return;
  }
  var navigation = window.navigation;
  function report() {
    parent.postMessage({
      arcPreview: 1,
      type: 'page.at',
      path: location.pathname + location.search + location.hash,
      canGoBack: navigation ? navigation.canGoBack : false,
    }, '*');
  }
  function ignore() {}
  addEventListener('pageshow', function (event) {
    if (event.persisted) {
      report();
    }
  });
  if (navigation) {
    navigation.addEventListener('currententrychange', report);
    addEventListener('message', function (event) {
      var message = event.data;
      if (event.source !== parent || !message || message.arcPreview !== ${PREVIEW_PAGE_BACK_MESSAGE.arcPreview} || message.type !== '${PREVIEW_PAGE_BACK_MESSAGE.type}') {
        return;
      }
      var result = navigation.back();
      result.committed.catch(ignore);
      result.finished.catch(ignore);
    });
  } else {
    addEventListener('hashchange', report);
    addEventListener('popstate', report);
  }
  report();
})();
`;

const TAG = Buffer.from(`<script src="${PREVIEW_PAGE_SCRIPT_PATH}"></script>`);
/** The most of a document that is held while the place of the tag is unknown. */
export const PAGE_SCRIPT_SEARCH_BYTES = 64 * 1024;

const UTF8_BOM = '\xef\xbb\xbf';
/** What may come before `<head>`, by how it starts. */
const PROLOGUE = ['<!', '<?', '<html', '<head'];
const START_TAG = /^<(html|head)(?=[\s/>])(?:[^>"']|"[^"]*"|'[^']*')*>/i;

/**
 * Whether the answer to a request is a page that takes the script: HTML, in full, for a request that loads a document.
 * A compressed body takes none, since the tag cannot go inside it.
 */
export function takesPageScript({ method, secFetchDest, accept, status, contentType, contentEncoding }: {
  readonly method: string;
  readonly secFetchDest: string | undefined;
  readonly accept: string | undefined;
  readonly status: number;
  readonly contentType: string | undefined;
  readonly contentEncoding?: string;
}): boolean {
  return isDocumentRequest(method, secFetchDest, accept)
    && status !== 204 && status !== 206 && status !== 304
    && /^\s*text\/html\s*(;|$)/i.test(contentType ?? '')
    && (contentEncoding === undefined || contentEncoding.toLowerCase() === 'identity');
}

/**
 * `document`, or its beginning, with the script tag right after the opening `<head>` tag, else after the doctype, else
 * at the start: never before the doctype, which would put the page in quirks mode. `undefined` while the bytes read do
 * not tell the place and `complete` says more may come.
 */
export function insertPageScript(document: Buffer, complete: boolean): Buffer | undefined {
  const offset = pageScriptOffset(document.toString('latin1'), complete);
  return offset === undefined ? undefined : Buffer.concat([document.subarray(0, offset), TAG, document.subarray(offset)]);
}

/** The bytes of a `latin1` string are its characters, so an offset in one is an offset in the other. */
function pageScriptOffset(text: string, complete: boolean): number | undefined {
  let fallback = text.startsWith(UTF8_BOM) ? UTF8_BOM.length : 0;
  let position = fallback;
  if (!complete && UTF8_BOM.startsWith(text)) {
    return undefined;
  }
  for (;;) {
    position += /^[\t\n\f\r ]*/.exec(text.slice(position))![0].length;
    const rest = text.slice(position);
    const lower = rest.slice(0, '<!doctype'.length).toLowerCase();
    const tag = START_TAG.exec(rest);
    let length: number | undefined;
    if (tag) {
      length = tag[0].length;
      if (tag[1]!.toLowerCase() === 'head') {
        return position + length;
      }
    } else if (lower.startsWith('<!--')) {
      const end = rest.indexOf('-->', 2);
      length = end === -1 ? undefined : end + 3;
    } else if (lower.startsWith('<!') || lower.startsWith('<?')) {
      const end = rest.indexOf('>');
      length = end === -1 ? undefined : end + 1;
      if (length !== undefined && lower === '<!doctype') {
        fallback = position + length;
      }
    } else if (!/^<(html|head)[\s/]/i.test(rest) && !PROLOGUE.some(start => start.startsWith(lower))) {
      return fallback;
    }
    if (length === undefined) {
      return complete ? fallback : undefined;
    }
    position += length;
  }
}
