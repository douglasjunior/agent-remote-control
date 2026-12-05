import { ISplashBrowserWindow, SPLASH_STATE_CHANNEL, SplashState, SplashWindow, splashWindowOptions } from './splash-window.js';


class FakeSplash implements ISplashBrowserWindow {
  sent: SplashState[] = [];
  shown = 0;
  closed = 0;
  loadedPages: string[] = [];
  private closedListener: () => void = () => undefined;

  async loadFile(path: string) {
    this.loadedPages.push(path);
  }

  send(channel: string, state: SplashState) {
    expect(channel).toBe(SPLASH_STATE_CHANNEL);
    this.sent.push(state);
  }

  show() {
    this.shown++;
  }

  close() {
    this.closed++;
    this.closedListener();
  }

  onClosed(listener: () => void) {
    this.closedListener = listener;
  }

  userCloses() {
    this.closedListener();
  }
}

function create() {
  const windows: FakeSplash[] = [];
  let abandoned = 0;
  const splash = new SplashWindow(() => {
    const window = new FakeSplash();
    windows.push(window);
    return window;
  }, '/splash/index.html', () => abandoned++);
  return { splash, windows, abandoned: () => abandoned };
}

const STARTING: SplashState = { kind: 'starting' };

describe('SplashWindow', () => {
  it('should lock the page down: isolated, sandboxed, with only its preload', () => {
    expect(splashWindowOptions('/preload.cjs').webPreferences).toEqual({
      preload: '/preload.cjs',
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    });
  });

  it('should load the page once, show the window and send each state', async () => {
    const { splash, windows } = create();

    await splash.show(STARTING);
    await splash.show({ kind: 'error', lines: ['boom'] });

    expect(windows).toHaveLength(1);
    expect(windows[0].loadedPages).toEqual(['/splash/index.html']);
    expect(windows[0].sent).toEqual([STARTING, { kind: 'error', lines: ['boom'] }]);
    expect(windows[0].shown).toBe(2);
  });

  it('should resolve a question with the button the page reports', async () => {
    const { splash } = create();

    const answer = splash.ask({ kind: 'choose-folder', suggested: '/home/ana/ARC Projects' });
    splash.handleAction('use-suggested');

    expect(await answer).toBe('use-suggested');
  });

  it('should drop an action nobody asked for and one that is not a button', async () => {
    const { splash } = create();
    splash.handleAction('try-again');

    const answer = splash.ask(STARTING);
    splash.handleAction('format-disk');
    splash.handleAction('open-logs');
    splash.handleAction('try-again');

    expect(await answer).toBe('open-logs');
  });

  it('should close the window and forget the question on hide', async () => {
    const { splash, windows, abandoned } = create();
    const answer = splash.ask(STARTING);

    splash.hide();
    splash.hide();
    splash.handleAction('try-again');
    await splash.show(STARTING);

    expect(windows[0].closed).toBe(1);
    expect(abandoned()).toBe(0);
    expect(windows).toHaveLength(2);
    void answer;
  });

  it('should tell the app when the window is closed with a question waiting', async () => {
    const { splash, windows, abandoned } = create();
    void splash.ask(STARTING);

    windows[0].userCloses();
    windows[0].userCloses();

    expect(abandoned()).toBe(1);
  });

  it('should open a new window after the person closed one with nothing asked', async () => {
    const { splash, windows, abandoned } = create();
    await splash.show(STARTING);

    windows[0].userCloses();
    await splash.show(STARTING);

    expect(abandoned()).toBe(0);
    expect(windows).toHaveLength(2);
  });

  it('should not send to a window closed while its page loaded', async () => {
    const { splash, windows } = create();

    const shown = splash.show(STARTING);
    windows[0].userCloses();
    await shown;

    expect(windows[0].sent).toEqual([]);
  });
});
