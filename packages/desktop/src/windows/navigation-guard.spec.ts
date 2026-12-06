import { GuardedListeners, IGuardedContents, NavigationGuard, WindowOpenDetails } from './navigation-guard.js';


type NavigationEventName = 'will-frame-navigate' | 'will-redirect';

class FakeContents implements IGuardedContents {
  listeners: Partial<GuardedListeners> = {};
  openHandler?: (details: WindowOpenDetails) => { action: 'deny' };

  on<E extends keyof GuardedListeners>(event: E, listener: GuardedListeners[E]) {
    this.listeners[event] = listener;
  }

  attachWebview() {
    let prevented = false;
    this.listeners['will-attach-webview']!({ preventDefault: () => (prevented = true) });
    return prevented;
  }

  setWindowOpenHandler(handler: (details: WindowOpenDetails) => { action: 'deny' }) {
    this.openHandler = handler;
  }

  navigate(event: NavigationEventName, url: string, isMainFrame = true) {
    let prevented = false;
    this.listeners[event]!({
      url,
      isMainFrame,
      preventDefault: () => {
        prevented = true;
      },
    });
    return prevented;
  }
}

function create(origins: string[] = ['app://arc']) {
  const opened: string[] = [];
  const contents = new FakeContents();
  new NavigationGuard(origins, url => opened.push(url)).attach(contents);
  return { contents, opened };
}

describe('NavigationGuard', () => {
  const events: NavigationEventName[] = ['will-frame-navigate', 'will-redirect'];

  it.each(events)('should let %s stay on the renderer origin', (event) => {
    const { contents, opened } = create();

    expect(contents.navigate(event, 'app://arc/c/1')).toBe(false);
    expect(contents.navigate(event, 'app://arc/?share=1')).toBe(false);
    expect(opened).toEqual([]);
  });

  it('should let the window stay on the development server origin when there is one', () => {
    const { contents, opened } = create(['app://arc', 'http://localhost:5174']);

    expect(contents.navigate('will-frame-navigate', 'http://localhost:5174/c/1')).toBe(false);
    expect(contents.navigate('will-frame-navigate', 'http://localhost:5175/')).toBe(true);
    expect(opened).toEqual(['http://localhost:5175/']);
  });

  it.each(events)('should stop %s of the main frame to another origin and open it in the browser', (event) => {
    const { contents, opened } = create();

    expect(contents.navigate(event, 'https://example.com/docs')).toBe(true);
    expect(contents.navigate(event, 'http://127.0.0.1:4400/')).toBe(true);
    expect(contents.navigate(event, 'app://other/')).toBe(true);

    expect(opened).toEqual(['https://example.com/docs', 'http://127.0.0.1:4400/']);
  });

  it.each(events)('should let %s of a subframe reach a loopback HTTP address, where the preview proxy listens', (event) => {
    const { contents, opened } = create();

    expect(contents.navigate(event, 'http://127.0.0.1:4400/', false)).toBe(false);
    expect(contents.navigate(event, 'http://localhost:4400/about', false)).toBe(false);
    expect(contents.navigate(event, 'http://[::1]:4400/', false)).toBe(false);
    expect(opened).toEqual([]);
  });

  it.each(events)('should stop %s of a subframe to anything else without opening it', (event) => {
    const { contents, opened } = create();

    expect(contents.navigate(event, 'https://example.com/', false)).toBe(true);
    expect(contents.navigate(event, 'https://127.0.0.1:4400/', false)).toBe(true);
    expect(contents.navigate(event, 'http://192.168.0.2:4400/', false)).toBe(true);
    expect(contents.navigate(event, 'file:///etc/passwd', false)).toBe(true);
    expect(contents.navigate(event, 'not a url', false)).toBe(true);

    expect(opened).toEqual([]);
  });

  it('should stop and not open what is not a web address', () => {
    const { contents, opened } = create();

    expect(contents.navigate('will-frame-navigate', 'file:///etc/passwd')).toBe(true);
    expect(contents.navigate('will-frame-navigate', 'not a url')).toBe(true);
    expect(contents.navigate('will-frame-navigate', 'javascript:alert(1)')).toBe(true);

    expect(opened).toEqual([]);
  });

  it('should never attach a webview', () => {
    const { contents } = create();

    expect(contents.attachWebview()).toBe(true);
  });

  it('should deny every new window and send web addresses to the browser', () => {
    const { contents, opened } = create();

    expect(contents.openHandler!({ url: 'app://arc/preview' })).toEqual({ action: 'deny' });
    expect(contents.openHandler!({ url: 'https://claude.ai/login' })).toEqual({ action: 'deny' });
    expect(contents.openHandler!({ url: 'ftp://host/file' })).toEqual({ action: 'deny' });

    expect(opened).toEqual(['https://claude.ai/login']);
  });
});
