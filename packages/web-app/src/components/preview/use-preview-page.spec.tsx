import { act, renderHook } from '@testing-library/react';

import { usePreviewPage } from './use-preview-page.js';


const ORIGIN = 'http://arc.local:5201';

type Props = { readonly preview: string | null; readonly origin: string | null };

function setup(initialProps: Props = { preview: 'shop|web', origin: ORIGIN }) {
  const iframe = document.body.appendChild(document.createElement('iframe'));
  const hook = renderHook(({ preview, origin }: Props) => usePreviewPage(preview, origin), { initialProps });
  hook.result.current.frame.current = iframe;
  return { iframe, ...hook };
}

function post(source: Window | null, data: unknown, origin = ORIGIN) {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { source, origin, data }));
  });
}

const report = (path: string, canGoBack = true) => ({ arcPreview: 1, type: 'page.at', path, canGoBack });

describe('usePreviewPage', () => {
  afterEach(() => {
    document.body.replaceChildren();
    rs.restoreAllMocks();
  });

  it('should start at the root with no history', () => {
    const { result } = setup();

    expect(result.current).toMatchObject({ path: '/', canGoBack: false, loads: 0 });
  });

  it('should take the address the frame reports, without the session', () => {
    const { iframe, result } = setup();

    post(iframe.contentWindow, report('/a?__arc_session=abc#top'));

    expect(result.current).toMatchObject({ path: '/a#top', canGoBack: true, loads: 0 });
  });

  it('should ignore a message that is not a report of the frame from the origin of the preview', () => {
    const { iframe, result } = setup();

    post(window, report('/other-window'));
    post(null, report('/no-source'));
    post(iframe.contentWindow, report('/other-origin'), 'https://evil.example');
    post(iframe.contentWindow, { arcPreview: 1, type: 'socket.open' });

    expect(result.current).toMatchObject({ path: '/', canGoBack: false });
  });

  it('should ignore a report before the frame is there', () => {
    const { iframe, result } = setup();
    result.current.frame.current = null;

    post(iframe.contentWindow, report('/a'));

    expect(result.current.path).toBe('/');
  });

  it('should load the same page again on reload and another one on a new address', () => {
    const { iframe, result } = setup();
    post(iframe.contentWindow, report('/a'));

    act(() => result.current.reload());
    expect(result.current).toMatchObject({ path: '/a', canGoBack: false, loads: 1 });

    act(() => result.current.goTo('/b'));
    expect(result.current).toMatchObject({ path: '/b', loads: 2 });
  });

  it('should keep the address for the same preview and start another at the root', () => {
    const { iframe, result, rerender } = setup();
    post(iframe.contentWindow, report('/a'));

    rerender({ preview: 'shop|web', origin: 'http://arc.local:5301' });
    expect(result.current.path).toBe('/a');

    rerender({ preview: 'shop|admin', origin: ORIGIN });
    expect(result.current).toMatchObject({ path: '/', canGoBack: false });
  });

  it('should start again at the root when an earlier preview comes back, and keep the address after a moment with none', () => {
    const { iframe, result, rerender } = setup();
    post(iframe.contentWindow, report('/a'));

    rerender({ preview: null, origin: null });
    expect(result.current.path).toBe('/');
    rerender({ preview: 'shop|web', origin: ORIGIN });
    expect(result.current.path).toBe('/a');

    rerender({ preview: 'shop|admin', origin: ORIGIN });
    rerender({ preview: 'shop|web', origin: ORIGIN });
    expect(result.current.path).toBe('/');
  });

  it('should ask the frame to go back, only to the origin of the preview', () => {
    const { iframe, result, rerender } = setup();
    const posted = rs.spyOn(iframe.contentWindow!, 'postMessage').mockImplementation(() => undefined);

    act(() => result.current.back());
    rerender({ preview: 'shop|web', origin: null });
    act(() => result.current.back());

    expect(posted.mock.calls).toEqual([[{ arcPreview: 1, type: 'page.back' }, ORIGIN]]);
  });
});
