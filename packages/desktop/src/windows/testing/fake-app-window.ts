import { IAppWindow } from '../main-window.js';
import { IGuardedContents, NavigationEvent, PreventableEvent, WindowOpenDetails } from '../navigation-guard.js';


export class FakeAppWindow implements IAppWindow {
  loaded: string[] = [];
  sent: { channel: string; payload: unknown }[] = [];
  actions: string[] = [];
  minimized = false;
  focused = false;
  currentUrl = '';
  readonly contentsId = 11;
  readonly contents: IGuardedContents & { preventedNavigations: string[]; navigate(url: string): void };
  private closedListener: () => void = () => undefined;
  titles: string[] = [];
  represented: string[] = [];
  private navigationListener: (event: NavigationEvent) => void = () => undefined;
  private titleListener: (event: PreventableEvent, title: string) => void = () => undefined;
  private openHandler: (details: WindowOpenDetails) => { action: 'deny' } = () => ({ action: 'deny' });

  /** `loadGate` holds every load until it resolves. */
  constructor(private readonly loadGate: Promise<void> = Promise.resolve()) {
    const preventedNavigations: string[] = [];
    this.contents = {
      preventedNavigations,
      on: (event: string, listener: (event: never, value: never) => void) => {
        if (event === 'will-navigate') {
          this.navigationListener = listener as (event: NavigationEvent) => void;
        } else if (event === 'page-title-updated') {
          this.titleListener = listener as (event: PreventableEvent, title: string) => void;
        }
      },
      setWindowOpenHandler: (handler) => {
        this.openHandler = handler;
      },
      navigate: (url) => {
        this.navigationListener({ url, isMainFrame: true, preventDefault: () => preventedNavigations.push(url) });
      },
    };
  }

  setTitle(title: string) {
    this.titles.push(title);
  }

  setRepresentedFilename(path: string) {
    this.represented.push(path);
  }

  /** The page reports its title; returns whether the default title change was stopped. */
  retitle(title: string) {
    let prevented = false;
    this.titleListener({ preventDefault: () => (prevented = true) }, title);
    return prevented;
  }

  async loadURL(url: string) {
    await this.loadGate;
    this.loaded.push(url);
    this.currentUrl = url;
  }

  isFocused() {
    return this.focused;
  }

  url() {
    return this.currentUrl;
  }

  send(channel: string, payload: unknown) {
    this.sent.push({ channel, payload });
  }

  show() {
    this.actions.push('show');
  }

  focus() {
    this.actions.push('focus');
  }

  restore() {
    this.minimized = false;
    this.actions.push('restore');
  }

  isMinimized() {
    return this.minimized;
  }

  onClosed(listener: () => void) {
    this.closedListener = listener;
  }

  close() {
    this.closedListener();
  }

  open(url: string) {
    this.openHandler({ url });
  }
}
