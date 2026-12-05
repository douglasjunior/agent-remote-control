import { MAIN_WINDOW_OPTIONS, MainWindow } from './main-window.js';
import { FakeAppWindow } from './testing/fake-app-window.js';


function create() {
  const windows: FakeAppWindow[] = [];
  const opened: string[] = [];
  const mainWindow = new MainWindow(() => {
    const window = new FakeAppWindow();
    windows.push(window);
    return window;
  }, url => opened.push(url));
  return { mainWindow, windows, opened };
}

const ADDRESS = { port: 4317, token: 'a b/c' };

describe('MainWindow', () => {
  it('should run the page isolated and sandboxed, without Node.js or a preload script', () => {
    expect(MAIN_WINDOW_OPTIONS.webPreferences).toEqual({ contextIsolation: true, sandbox: true, nodeIntegration: false });
  });

  it('should show the server origin with the token in the hash', async () => {
    const { mainWindow, windows } = create();

    await mainWindow.show(ADDRESS);

    expect(windows[0].loaded).toEqual(['http://127.0.0.1:4317/#token=a%20b%2Fc']);
    expect(windows[0].actions).toEqual(['show', 'focus']);
  });

  it('should tell the origin of the server once shown', async () => {
    const { mainWindow } = create();
    expect(mainWindow.serverOrigin).toBeUndefined();

    await mainWindow.show(ADDRESS);

    expect(mainWindow.serverOrigin).toBe('http://127.0.0.1:4317');
  });

  it('should load a path of the web app, such as the share dialog', async () => {
    const { mainWindow, windows } = create();

    await mainWindow.show(ADDRESS, '/?share=1');

    expect(windows[0].loaded).toEqual(['http://127.0.0.1:4317/?share=1#token=a%20b%2Fc']);
  });

  it('should reuse the open window and restore it when minimized', async () => {
    const { mainWindow, windows } = create();
    await mainWindow.show(ADDRESS);
    windows[0].minimized = true;

    await mainWindow.show(ADDRESS, '/c/1');

    expect(windows).toHaveLength(1);
    expect(windows[0].actions).toEqual(['show', 'focus', 'restore', 'show', 'focus']);
    expect(windows[0].navigated).toEqual(['/c/1']);
  });

  it('should move a page of the server to the path inside the web app, without loading the token again', async () => {
    const { mainWindow, windows } = create();
    await mainWindow.show(ADDRESS);

    await mainWindow.show(ADDRESS, '/c/1');
    await mainWindow.show(ADDRESS);

    expect(windows[0].loaded).toHaveLength(1);
    expect(windows[0].navigated).toEqual(['/c/1']);
  });

  it('should load the token again when the window shows no page of the server', async () => {
    const { mainWindow, windows } = create();
    await mainWindow.show(ADDRESS);
    windows[0].currentUrl = 'about:blank';

    await mainWindow.show(ADDRESS, '/c/1');

    expect(windows[0].loaded.at(-1)).toBe('http://127.0.0.1:4317/c/1#token=a%20b%2Fc');
    expect(windows[0].navigated).toEqual([]);
  });

  it('should load the token again after forgetting the server', async () => {
    const { mainWindow, windows } = create();
    await mainWindow.show(ADDRESS);

    mainWindow.forget();
    expect(mainWindow.serverOrigin).toBeUndefined();
    await mainWindow.show(ADDRESS, '/c/1');

    expect(windows[0].loaded).toHaveLength(2);
    expect(mainWindow.serverOrigin).toBe('http://127.0.0.1:4317');
  });

  it('should make a new window after the last one closed', async () => {
    const { mainWindow, windows } = create();
    await mainWindow.show(ADDRESS);

    windows[0].close();
    await mainWindow.show(ADDRESS);

    expect(windows).toHaveLength(2);
  });

  it('should keep the window on the server origin and send other addresses to the browser', async () => {
    const { mainWindow, windows, opened } = create();
    await mainWindow.show(ADDRESS);

    windows[0].contents.navigate('http://127.0.0.1:4317/c/2');
    windows[0].contents.navigate('https://example.com');
    windows[0].open('https://claude.ai/login');

    expect(windows[0].contents.preventedNavigations).toEqual(['https://example.com']);
    expect(opened).toEqual(['https://example.com', 'https://claude.ai/login']);
  });

  it('should follow a restarted server only while a window is open', async () => {
    const { mainWindow, windows } = create();

    await mainWindow.follow(ADDRESS);
    expect(windows).toHaveLength(0);

    await mainWindow.show(ADDRESS);
    await mainWindow.follow({ port: 4400, token: 't2' });
    expect(windows[0].loaded.at(-1)).toBe('http://127.0.0.1:4400/#token=t2');

    windows[0].contents.navigate('http://127.0.0.1:4400/x');
    expect(windows[0].contents.preventedNavigations).toEqual([]);
  });
});

describe('MainWindow.showsConversation', () => {
  const OPEN = 'http://127.0.0.1:4317/c/c%201';

  async function shown(configure: (window: FakeAppWindow) => void) {
    const { mainWindow, windows } = create();
    await mainWindow.show(ADDRESS);
    configure(windows[0]);
    return mainWindow;
  }

  it('should say no before a window exists', () => {
    expect(create().mainWindow.showsConversation('c1')).toBe(false);
  });

  it('should say yes for the focused window on that conversation', async () => {
    const mainWindow = await shown((window) => {
      window.focused = true;
      window.currentUrl = OPEN;
    });

    expect(mainWindow.showsConversation('c 1')).toBe(true);
    expect(mainWindow.showsConversation('c2')).toBe(false);
  });

  it('should say yes for a sub-path of the conversation and no for a longer id', async () => {
    const mainWindow = await shown((window) => {
      window.focused = true;
      window.currentUrl = 'http://127.0.0.1:4317/c/c1/files';
    });

    expect(mainWindow.showsConversation('c1')).toBe(true);
    expect(mainWindow.showsConversation('c')).toBe(false);
  });

  it('should say no when the window is not focused, is minimized or shows another page', async () => {
    const unfocused = await shown((window) => {
      window.currentUrl = OPEN;
    });
    const minimized = await shown((window) => {
      window.focused = true;
      window.minimized = true;
      window.currentUrl = OPEN;
    });
    const home = await shown((window) => {
      window.focused = true;
    });
    const blank = await shown((window) => {
      window.focused = true;
      window.currentUrl = 'not a url';
    });

    expect([unfocused, minimized, home, blank].map(mainWindow => mainWindow.showsConversation('c 1'))).toEqual([false, false, false, false]);
  });
});
