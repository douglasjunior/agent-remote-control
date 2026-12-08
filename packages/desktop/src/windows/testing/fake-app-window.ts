import { IAppWindow } from '../main-window.js';
import { GuardedListeners, IGuardedContents, WindowOpenDetails } from '../navigation-guard.js';


export class FakeAppWindow implements IAppWindow {
  loaded: string[] = [];
  sent: { channel: string; payload: unknown }[] = [];
  actions: string[] = [];
  minimized = false;
  focused = false;
  currentUrl = '';
  readonly contentsId = 11;
  readonly contents: IGuardedContents & { preventedNavigations: string[]; navigate(url: string): void };
  private closeListener: () => void = () => undefined;
  private closedListener: () => void = () => undefined;
  titles: string[] = [];
  represented: string[] = [];
  private readonly listeners: Partial<GuardedListeners> = {};
  private openHandler: (details: WindowOpenDetails) => { action: 'deny' } = () => ({ action: 'deny' });

  /** `loadGate` holds every load until it resolves. */
  constructor(private readonly loadGate: Promise<void> = Promise.resolve()) {
    const preventedNavigations: string[] = [];
    this.contents = {
      preventedNavigations,
      on: <E extends keyof GuardedListeners>(event: E, listener: GuardedListeners[E]) => {
        this.listeners[event] = listener;
      },
      setWindowOpenHandler: (handler) => {
        this.openHandler = handler;
      },
      navigate: (url) => {
        this.listeners['will-frame-navigate']?.({ url, isMainFrame: true, preventDefault: () => preventedNavigations.push(url) });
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
    this.listeners['page-title-updated']?.({ preventDefault: () => (prevented = true) }, title);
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

  onClose(listener: () => void) {
    this.closeListener = listener;
  }

  onClosed(listener: () => void) {
    this.closedListener = listener;
  }

  close() {
    this.closeListener();
    this.closedListener();
  }

  open(url: string) {
    this.openHandler({ url });
  }
}
