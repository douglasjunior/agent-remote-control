import { IGuardedContents, NavigationEvent, NavigationGuard, WindowOpenDetails } from './navigation-guard.js';


class FakeContents implements IGuardedContents {
  listeners = new Map<string, (event: NavigationEvent, url: string) => void>();
  openHandler?: (details: WindowOpenDetails) => { action: 'deny' };

  on(event: string, listener: (event: NavigationEvent, url: string) => void) {
    this.listeners.set(event, listener);
  }

  setWindowOpenHandler(handler: (details: WindowOpenDetails) => { action: 'deny' }) {
    this.openHandler = handler;
  }

  navigate(event: 'will-navigate' | 'will-redirect', url: string) {
    let prevented = false;
    this.listeners.get(event)!({
      preventDefault: () => {
        prevented = true;
      },
    }, url);
    return prevented;
  }
}

function create(origin: string | null = 'http://127.0.0.1:4317') {
  const opened: string[] = [];
  const contents = new FakeContents();
  new NavigationGuard(() => origin ?? undefined, url => opened.push(url)).attach(contents);
  return { contents, opened };
}

describe('NavigationGuard', () => {
  it.each(['will-navigate', 'will-redirect'] as const)('should let %s stay on the server origin', (event) => {
    const { contents, opened } = create();

    expect(contents.navigate(event, 'http://127.0.0.1:4317/c/1#token=abc')).toBe(false);
    expect(contents.navigate(event, 'http://127.0.0.1:4317/?share=1')).toBe(false);
    expect(opened).toEqual([]);
  });

  it.each(['will-navigate', 'will-redirect'] as const)('should stop %s to another origin and open it in the browser', (event) => {
    const { contents, opened } = create();

    expect(contents.navigate(event, 'https://example.com/docs')).toBe(true);
    expect(contents.navigate(event, 'http://127.0.0.1:4400/')).toBe(true);
    expect(contents.navigate(event, 'http://localhost:4317/')).toBe(true);

    expect(opened).toEqual(['https://example.com/docs', 'http://127.0.0.1:4400/', 'http://localhost:4317/']);
  });

  it('should stop and not open what is not a web address', () => {
    const { contents, opened } = create();

    expect(contents.navigate('will-navigate', 'file:///etc/passwd')).toBe(true);
    expect(contents.navigate('will-navigate', 'not a url')).toBe(true);
    expect(contents.navigate('will-navigate', 'javascript:alert(1)')).toBe(true);

    expect(opened).toEqual([]);
  });

  it('should stop every navigation while the server has no origin', () => {
    const { contents, opened } = create(null);

    expect(contents.navigate('will-navigate', 'http://127.0.0.1:4317/')).toBe(true);
    expect(opened).toEqual(['http://127.0.0.1:4317/']);
  });

  it('should deny every new window and send web addresses to the browser', () => {
    const { contents, opened } = create();

    expect(contents.openHandler!({ url: 'http://127.0.0.1:4317/preview' })).toEqual({ action: 'deny' });
    expect(contents.openHandler!({ url: 'https://claude.ai/login' })).toEqual({ action: 'deny' });
    expect(contents.openHandler!({ url: 'ftp://host/file' })).toEqual({ action: 'deny' });

    expect(opened).toEqual(['http://127.0.0.1:4317/preview', 'https://claude.ai/login']);
  });
});
