import { PREVIEW_PAGE_BACK_MESSAGE, PREVIEW_PAGE_SCRIPT_PATH, previewPageReportSchema } from '@agent-remote-control/protocol/preview';
import { runInNewContext } from 'node:vm';

import { insertPageScript, PREVIEW_PAGE_SCRIPT, takesPageScript } from './preview-page-script.util.js';


const TAG = `<script src="${PREVIEW_PAGE_SCRIPT_PATH}"></script>`;
const BOM = '\uFEFF';

describe('insertPageScript', () => {
  const insert = (document: string, complete = true) => insertPageScript(Buffer.from(document), complete)?.toString('utf8');

  /** `|` marks where the tag goes. */
  it.each([
    '<!doctype html><html><head>|<title>é</title></head></html>',
    '<!DOCTYPE html>\n<html lang="en">\n<HEAD data-x="a>b" data-y=\'>\'>|</HEAD>',
    '<head>|<meta charset="utf-8">',
    '<!-- <head> --><!--><?xml version="1.0"?><html><!-- x --><head\n>|',
    `${BOM}<head>|`,
    '<!doctype html>|<html><body><head></head></body></html>',
    '<!doctype html>|<title>t</title>',
    '<!doctype html>|<header>h</header>',
    '|<p>bare <head></p>',
    '|text',
    '|</head>',
    `${BOM}|<p></p>`,
    '|',
  ])('should put the tag in %j', (marked) => {
    expect(insert(marked.replace('|', ''))).toBe(marked.replace('|', TAG));
  });

  it.each([
    ['', ''],
    ['\xef', ''],
    ['<', ''],
    ['<!-', ''],
    ['<!-- <head>', ''],
    ['<!doctype ht', ''],
    ['<!doctype html>\n<ht', '<!doctype html>'],
    ['<!doctype html><html lang="en', '<!doctype html>'],
    ['<!doctype html><head', '<!doctype html>'],
    ['<!doctype html><head data-x=">', '<!doctype html>'],
  ])('should wait for more of %j, and fall back once there is no more', (beginning, before) => {
    const bytes = Buffer.from(beginning, 'latin1');

    expect(insertPageScript(bytes, false)).toBeUndefined();
    expect(insertPageScript(bytes, true)!.toString('latin1')).toBe(before + TAG + beginning.slice(before.length));
  });
});

describe('takesPageScript', () => {
  const page = { method: 'GET', secFetchDest: 'iframe', accept: 'text/html', status: 200, contentType: 'text/html; charset=utf-8' };

  it.each([
    ['a framed document', {}],
    ['a document named by Accept alone', { secFetchDest: undefined }],
    ['an error page', { status: 500 }],
    ['an identity encoding', { contentEncoding: 'Identity' }],
    ['a bare content type', { contentType: 'TEXT/HTML' }],
  ])('should take %s', (_name, change) => {
    expect(takesPageScript({ ...page, ...change })).toBe(true);
  });

  it.each([
    ['a fetched fragment', { secFetchDest: 'empty' }],
    ['a HEAD', { method: 'HEAD' }],
    ['a form post', { method: 'POST' }],
    ['no content', { status: 204 }],
    ['a partial answer', { status: 206 }],
    ['a revalidation', { status: 304 }],
    ['another type', { contentType: 'text/plain' }],
    ['no type', { contentType: undefined }],
    ['a compressed body', { contentEncoding: 'br' }],
  ])('should not take %s', (_name, change) => {
    expect(takesPageScript({ ...page, ...change })).toBe(false);
  });
});

describe('the page script', () => {
  type Listener = (event: Record<string, unknown>) => void;

  function listeners() {
    const registered = new Map<string, Listener>();
    return {
      add: (type: string, listener: Listener) => registered.set(type, listener),
      emit: (type: string, event: Record<string, unknown> = {}) => registered.get(type)?.(event),
      types: () => [...registered.keys()],
    };
  }

  function run({ framed = true, nested = false, navigationApi = true } = {}) {
    const posted: [unknown, string][] = [];
    const back = { calls: 0, handled: 0 };
    const rejected = () => ({
      catch: (handler: () => void) => {
        handler();
        back.handled += 1;
      },
    });
    const navigationEvents = listeners();
    const windowEvents = listeners();
    const navigation = {
      canGoBack: false,
      addEventListener: navigationEvents.add,
      back: () => {
        back.calls += 1;
        return { committed: rejected(), finished: rejected() };
      },
    };
    const location = { pathname: '/a', search: '?q=1', hash: '#h' };
    const tag = {
      removed: false, remove: () => {
        tag.removed = true;
      },
    };
    const context: Record<string, unknown> = {
      document: { currentScript: tag },
      location,
      addEventListener: windowEvents.add,
      navigation: navigationApi ? navigation : undefined,
    };
    const app = { postMessage: (message: unknown, origin: string) => posted.push([JSON.parse(JSON.stringify(message)), origin]) };
    context.window = context;
    context.parent = framed ? app : context;
    context.top = nested ? {} : context.parent;
    runInNewContext(PREVIEW_PAGE_SCRIPT, context);
    return { posted, back, navigation, navigationEvents, windowEvents, location, tag, app };
  }

  const at = (path: string, canGoBack: boolean) => [{ arcPreview: 1, type: 'page.at', path, canGoBack }, '*'];

  it('should remove its tag and report where the page is', () => {
    const page = run();

    expect(page.tag.removed).toBe(true);
    expect(page.posted).toEqual([at('/a?q=1#h', false)]);
    expect(previewPageReportSchema.safeParse(page.posted[0]![0]).success).toBe(true);
  });

  it('should report each navigation and a page restored from the back cache', () => {
    const page = run();

    page.location.pathname = '/b';
    page.navigation.canGoBack = true;
    page.navigationEvents.emit('currententrychange');
    page.windowEvents.emit('pageshow', { persisted: false });
    page.windowEvents.emit('pageshow', { persisted: true });

    expect(page.posted.slice(1)).toEqual([at('/b?q=1#h', true), at('/b?q=1#h', true)]);
  });

  it('should go back in the frame when the app page asks, ignoring a navigation that does not happen', () => {
    const page = run();

    page.windowEvents.emit('message', { source: page.app, data: PREVIEW_PAGE_BACK_MESSAGE });

    expect(page.back).toEqual({ calls: 1, handled: 2 });
  });

  it.each([
    ['another window', { source: {}, data: PREVIEW_PAGE_BACK_MESSAGE }],
    ['no data', { data: null }],
    ['another protocol', { data: { arcPreview: 2, type: 'page.back' } }],
    ['another message', { data: { arcPreview: 1, type: 'socket.opened' } }],
  ])('should not go back for %s', (_name, event) => {
    const page = run();

    page.windowEvents.emit('message', { source: page.app, ...event });

    expect(page.back.calls).toBe(0);
  });

  it('should follow hash and history traversals without the Navigation API, never going back', () => {
    const page = run({ navigationApi: false });

    page.windowEvents.emit('hashchange');
    page.windowEvents.emit('popstate');

    expect(page.posted).toEqual([at('/a?q=1#h', false), at('/a?q=1#h', false), at('/a?q=1#h', false)]);
    expect(page.windowEvents.types()).not.toContain('message');
  });

  it.each([
    ['is not framed', { framed: false }],
    ['is a frame inside the page', { nested: true }],
  ])('should stay silent when the page %s', (_name, options) => {
    const page = run(options);

    expect(page.tag.removed).toBe(true);
    expect(page.posted).toEqual([]);
    expect(page.windowEvents.types()).toEqual([]);
  });

  it('should run without a current script', () => {
    const context: Record<string, unknown> = { document: { currentScript: null } };
    context.window = context;
    context.parent = context;

    expect(() => runInNewContext(PREVIEW_PAGE_SCRIPT, context)).not.toThrow();
  });
});
