import { IAppWindow } from '../main-window.js';
import { IGuardedContents, NavigationEvent, WindowOpenDetails } from '../navigation-guard.js';


export class FakeAppWindow implements IAppWindow {
  loaded: string[] = [];
  navigated: string[] = [];
  actions: string[] = [];
  minimized = false;
  focused = false;
  currentUrl = '';
  readonly contents: IGuardedContents & { preventedNavigations: string[]; navigate(url: string): void };
  private closedListener: () => void = () => undefined;
  private navigationListener: (event: NavigationEvent, url: string) => void = () => undefined;
  private openHandler: (details: WindowOpenDetails) => { action: 'deny' } = () => ({ action: 'deny' });

  constructor() {
    const preventedNavigations: string[] = [];
    this.contents = {
      preventedNavigations,
      on: (_event, listener) => {
        this.navigationListener = listener;
      },
      setWindowOpenHandler: (handler) => {
        this.openHandler = handler;
      },
      navigate: (url) => {
        this.navigationListener({ preventDefault: () => preventedNavigations.push(url) }, url);
      },
    };
  }

  async loadURL(url: string) {
    this.loaded.push(url);
    this.currentUrl = url;
  }

  isFocused() {
    return this.focused;
  }

  url() {
    return this.currentUrl;
  }

  async navigateTo(path: string) {
    this.navigated.push(path);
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
