import { mainWindowOptions, MainWindow } from './main-window.js';
import { FakeAppWindow } from './testing/fake-app-window.js';


function create(appUrl = 'app://arc', loadGate?: Promise<void>, platform = 'darwin') {
  const windows: FakeAppWindow[] = [];
  const opened: string[] = [];
  const closed: string[] = [];
  const loadFailures: unknown[] = [];
  const mainWindow = new MainWindow(() => {
    const window = new FakeAppWindow(loadGate);
    windows.push(window);
    return window;
  }, url => opened.push(url), { appUrl, navigateChannel: 'navigate', share: { channel: 'share', path: '/?share=1' }, home: '/Users/ana', platform, onClosed: () => closed.push('closed'), onLoadFailed: error => loadFailures.push(error) });
  return { mainWindow, windows, opened, closed, loadFailures };
}

describe('MainWindow', () => {
  it('should run the page isolated and sandboxed, with the preload script as its only bridge', () => {
    expect(mainWindowOptions('/app/preload.cjs', false).webPreferences).toEqual({
      preload: '/app/preload.cjs',
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    });
  });

  it('should paint the window in the color of the theme before the page loads', () => {
    expect(mainWindowOptions('/app/preload.cjs', false).backgroundColor).toBe('#ffffff');
    expect(mainWindowOptions('/app/preload.cjs', true).backgroundColor).toBe('#0c0e0f');
  });

  describe('title', () => {
    it('should add the projects folder to the title of the page, from the home folder, and follow the page', async () => {
      const { mainWindow, windows } = create();
      mainWindow.setFolder('/Users/ana/ARC Projects');
      await mainWindow.show();

      expect(windows[0].titles).toEqual(['ARC — ~/ARC Projects']);
      expect(windows[0].represented).toEqual(['/Users/ana/ARC Projects']);
      expect(windows[0].retitle('Agent Remote Control')).toBe(true);

      expect(windows[0].titles.at(-1)).toBe('Agent Remote Control — ~/ARC Projects');
    });

    it('should change the title of the open window when the folder changes', async () => {
      const { mainWindow, windows } = create();
      mainWindow.setFolder('/Users/ana/A');
      await mainWindow.show();

      mainWindow.setFolder('/mnt/drive/B');

      expect(windows[0].titles.at(-1)).toBe('ARC — /mnt/drive/B');
      expect(windows[0].represented.at(-1)).toBe('/mnt/drive/B');
    });

    it('should keep the plain title while there is no folder, and set a folder before any window exists', async () => {
      const { mainWindow, windows } = create();
      mainWindow.setFolder(undefined);
      await mainWindow.show();

      expect(windows[0].titles).toEqual(['ARC']);
      expect(windows[0].represented).toEqual([]);
    });

    it('should set the proxy icon of the title on macOS only', async () => {
      const { mainWindow, windows } = create('app://arc', undefined, 'linux');
      mainWindow.setFolder('/home/ana/p');
      await mainWindow.show();

      expect(windows[0].represented).toEqual([]);
    });
  });

  it('should load the renderer and show the window', async () => {
    const { mainWindow, windows } = create();

    await mainWindow.show();

    expect(windows[0].loaded).toEqual(['app://arc/']);
    expect(windows[0].actions).toEqual(['show', 'focus']);
  });

  it('should load the open page again, and do nothing without a window', async () => {
    const { mainWindow, windows } = create();
    await mainWindow.reload();
    await mainWindow.show('/?share=1');

    await mainWindow.reload();

    expect(windows[0].loaded).toEqual(['app://arc/?share=1', 'app://arc/?share=1']);
  });

  it('should load a path of the app, such as the share dialog', async () => {
    const { mainWindow, windows } = create();

    await mainWindow.show('/?share=1');

    expect(windows[0].loaded).toEqual(['app://arc/?share=1']);
  });

  it('should open the share dialog over the home page of a new window', async () => {
    const { mainWindow, windows } = create();

    await mainWindow.share();

    expect(windows[0].loaded).toEqual(['app://arc/?share=1']);
    expect(windows[0].sent).toEqual([]);
  });

  it('should ask the open page to show the share dialog over what it shows, once it loaded', async () => {
    const { mainWindow, windows } = create();
    await mainWindow.show('/c/1');

    await mainWindow.share();

    expect(windows[0].loaded).toEqual(['app://arc/c/1']);
    expect(windows[0].actions).toEqual(['show', 'focus', 'show', 'focus']);
    expect(windows[0].sent).toEqual([{ channel: 'share', payload: null }]);
  });

  it.each(['//evil.example/x', '/\\evil.example', 'https://evil.example/', 'c/1', '', '/\t/evil.example', '/\n/evil.example', '/\r\\evil.example', '/a\u0000b'])('should open the root instead of the path %j', async (path) => {
    const { mainWindow, windows } = create();

    await mainWindow.show(path);

    expect(windows[0].loaded).toEqual(['app://arc/']);
  });

  it('should not ask an open window to move to a path outside the app', async () => {
    const { mainWindow, windows } = create();
    await mainWindow.show();

    await mainWindow.show('//evil.example/x');

    expect(windows[0].sent).toEqual([]);
  });

  it('should tell whether a web contents is the page of its window', async () => {
    const { mainWindow, windows } = create();
    expect(mainWindow.owns(11)).toBe(false);

    await mainWindow.show();

    expect(mainWindow.owns(windows[0].contentsId)).toBe(true);
    expect(mainWindow.owns(12)).toBe(false);
  });

  it('should load the development server while developing', async () => {
    const { mainWindow, windows } = create('http://localhost:5174');

    await mainWindow.show('/c/1');

    expect(windows[0].loaded).toEqual(['http://localhost:5174/c/1']);
  });

  it('should reuse the open window, restore it when minimized and ask the renderer to move to the path', async () => {
    const { mainWindow, windows } = create();
    await mainWindow.show();
    windows[0].minimized = true;

    await mainWindow.show('/c/1');
    await mainWindow.show();

    expect(windows).toHaveLength(1);
    expect(windows[0].loaded).toHaveLength(1);
    expect(windows[0].actions).toEqual(['show', 'focus', 'restore', 'show', 'focus', 'show', 'focus']);
    expect(windows[0].sent).toEqual([{ channel: 'navigate', payload: '/c/1' }]);
  });

  it('should wait for the page to load before asking it to move', async () => {
    let finish: () => void = () => undefined;
    const { mainWindow, windows } = create('app://arc', new Promise<void>((resolve) => {
      finish = resolve;
    }));
    const first = mainWindow.show();

    const second = mainWindow.show('/c/2');
    await Promise.resolve();
    expect(windows[0].sent).toEqual([]);
    finish();
    await Promise.all([first, second]);

    expect(windows[0].sent).toEqual([{ channel: 'navigate', payload: '/c/2' }]);
  });

  it('should make a new window after the last one closed, and tell it closed', async () => {
    const { mainWindow, windows, closed } = create();
    await mainWindow.show();

    windows[0].close();
    await mainWindow.show();

    expect(windows).toHaveLength(2);
    expect(closed).toEqual(['closed']);
  });

  it('should open a new window on the page the closed one showed, with its query and hash', async () => {
    const { mainWindow, windows } = create();
    await mainWindow.show();
    windows[0].currentUrl = `app://arc/settings?returnTo=%2Fc%2F42#network`;

    windows[0].close();
    await mainWindow.show();

    expect(windows[1].loaded).toEqual([`app://arc/settings?returnTo=%2Fc%2F42#network`]);
  });

  it('should open a new window on the home page when the closed one had not loaded a page yet', async () => {
    let finish!: () => void;
    const { mainWindow, windows } = create('app://arc', new Promise<void>(resolve => (finish = resolve)));
    const first = mainWindow.show();

    windows[0].close();
    finish();
    await first;
    await mainWindow.show();

    expect(windows[1].loaded).toEqual(['app://arc/']);
  });

  it('should give the dialogs a window in front of the person at once, making one when there is none', () => {
    const { mainWindow, windows } = create('app://arc', new Promise<void>(() => undefined));

    const owner = mainWindow.dialogOwner();

    expect(owner).toBe(windows[0]);
    expect(windows[0].actions).toEqual(['show', 'focus']);
  });

  it('should report a page that failed to load once, also for a window made for a dialog alone', async () => {
    const failure = new Error('ERR_FAILED');
    const { mainWindow, windows, loadFailures } = create('app://arc', Promise.reject(failure));

    expect(mainWindow.dialogOwner()).toBe(windows[0]);
    await rs.waitFor(() => expect(loadFailures).toEqual([failure]));
    expect(mainWindow.dialogOwner()).toBe(windows[0]);
    await mainWindow.show();

    expect(loadFailures).toEqual([failure]);
  });

  describe('page loads', () => {
    type PendingLoad = { url: string; resolve: () => void; reject: (error: Error) => void };

    /** A window whose every load waits until the test settles it. */
    function createWithPendingLoads() {
      const loads: PendingLoad[] = [];
      const windows: FakeAppWindow[] = [];
      const loadFailures: unknown[] = [];
      const mainWindow = new MainWindow(() => {
        const window = new FakeAppWindow();
        window.loadURL = url => new Promise<void>((resolve, reject) => {
          loads.push({ url, resolve, reject });
          window.currentUrl = url;
        });
        windows.push(window);
        return window;
      }, () => undefined, { appUrl: 'app://arc', navigateChannel: 'navigate', share: { channel: 'share', path: '/?share=1' }, home: '/', platform: 'linux', onLoadFailed: error => loadFailures.push(error) });
      return { mainWindow, windows, loads, loadFailures };
    }

    it('should report a reload that failed and keep the window', async () => {
      const { mainWindow, windows, loads, loadFailures } = createWithPendingLoads();
      const shown = mainWindow.show();
      loads[0].resolve();
      await shown;
      const failure = new Error('ERR_CONNECTION_REFUSED');

      const reloaded = mainWindow.reload();
      loads[1].reject(failure);
      await reloaded;

      expect(loadFailures).toEqual([failure]);
      expect(mainWindow.dialogOwner()).toBe(windows[0]);
    });

    it('should not report a load that a newer one replaced, and wait for the newer one', async () => {
      const { mainWindow, loads, loadFailures } = createWithPendingLoads();
      let shownDone = false;
      const shown = mainWindow.show().then(() => {
        shownDone = true;
      });

      const reloaded = mainWindow.reload();
      loads[0].reject(new Error('ERR_ABORTED'));
      rs.useFakeTimers({ toFake: ['setTimeout'] });
      await rs.advanceTimersByTimeAsync(0);
      rs.useRealTimers();
      expect(shownDone).toBe(false);
      loads[1].resolve();
      await Promise.all([shown, reloaded]);

      expect(loadFailures).toEqual([]);
    });

    it('should not report the load of a window that closed while it loaded', async () => {
      const { mainWindow, windows, loads, loadFailures } = createWithPendingLoads();
      const shown = mainWindow.show();

      windows[0].close();
      loads[0].reject(new Error('ERR_ABORTED'));
      await shown;

      expect(loadFailures).toEqual([]);
    });
  });

  it('should restore a minimized window before a dialog opens over it', async () => {
    const { mainWindow, windows } = create();
    await mainWindow.show();
    windows[0].minimized = true;
    windows[0].actions = [];

    const owner = mainWindow.dialogOwner();

    expect(owner).toBe(windows[0]);
    expect(windows[0].actions).toEqual(['restore', 'show', 'focus']);
    expect(windows).toHaveLength(1);
  });

  it('should open a new window on the path it is given rather than the last page', async () => {
    const { mainWindow, windows } = create();
    await mainWindow.show();
    windows[0].currentUrl = `app://arc/c/42`;

    windows[0].close();
    await mainWindow.show('/c/7');

    expect(windows[1].loaded).toEqual([`app://arc/c/7`]);
  });

  it.each(['https://example.com/c/42', 'not an address', ''])('should open the home page after a window that showed %j', async (url) => {
    const { mainWindow, windows } = create();
    await mainWindow.show();
    windows[0].currentUrl = url;

    windows[0].close();
    await mainWindow.show();

    expect(windows[1].loaded).toEqual([`app://arc/`]);
  });

  it('should keep the window on the renderer origin and send other addresses to the browser', async () => {
    const { mainWindow, windows, opened } = create();
    await mainWindow.show();

    windows[0].contents.navigate('app://arc/c/2');
    windows[0].contents.navigate('https://example.com');
    windows[0].open('https://claude.ai/login');

    expect(windows[0].contents.preventedNavigations).toEqual(['https://example.com']);
    expect(opened).toEqual(['https://example.com', 'https://claude.ai/login']);
  });

  it('should send a message to the page only while there is a window', async () => {
    const { mainWindow, windows } = create();
    mainWindow.send('desktop:address', null);
    await mainWindow.show();

    mainWindow.send('desktop:address', { url: 'ws://127.0.0.1:1', token: 't' });

    expect(windows[0].sent).toEqual([{ channel: 'desktop:address', payload: { url: 'ws://127.0.0.1:1', token: 't' } }]);
  });
});

describe('MainWindow.showsConversation', () => {
  const OPEN = 'app://arc/c/c%201';

  async function shown(configure: (window: FakeAppWindow) => void) {
    const { mainWindow, windows } = create();
    await mainWindow.show();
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
      window.currentUrl = 'app://arc/c/c1/files';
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
