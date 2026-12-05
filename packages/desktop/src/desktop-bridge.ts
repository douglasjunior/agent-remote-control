import {
  DESKTOP_ADDRESS_CHANNEL,
  DESKTOP_STARTUP_CHANNEL,
  DESKTOP_UPDATE_CHANNEL,
  type DesktopAddress,
  type DesktopInit,
  type DesktopStartupState,
  type DesktopUpdateState,
} from '@agent-remote-control/protocol/desktop-api';
import { isSupportedLanguage, type UiLanguage } from '@agent-remote-control/protocol/ui-language';

import { originOf } from './windows/origin.js';


/** Who sends a request: the page's address and the id of the web contents that holds it. */
export type DesktopSender = {
  pageUrl: string;
  contentsId: number;
};

export type DesktopBridgeDependencies = {
  version: string;
  /** The origins of the renderer: only a page there is answered. */
  origins: readonly string[];
  /** Whether the web contents with that id is the main window's. */
  isWindowContents(contentsId: number): boolean;
  /** Lets the person choose a projects folder, starting at `startAt`; undefined when none is chosen. */
  chooseFolder(startAt: string): Promise<string | undefined>;
  /** Passes what a startup screen asked to the app, which validates it. */
  startupAction(action: unknown): void;
  /** Called when the renderer reports an authenticated connection to the server. */
  connected(): void;
  /** Sends a message to the renderer's preload script. */
  send(channel: string, payload: unknown): void;
  restartToUpdate(): void;
  openExternal(url: string): void;
  /** The language the person chose, or `null` while the system's language applies. */
  language(): UiLanguage | null;
  /** Saves the language the person chose in the interface. */
  setLanguage(language: UiLanguage): void;
};

/**
 * What the renderer may ask of the main process, and what the main process tells it: the server's address, the update
 * on offer, the links to open. Every request names the page and the web contents it comes from; it is answered only when
 * the contents is the main window's and the page is on the renderer's origins, so the preview's frames and an address the
 * window was sent to get nothing.
 */
export class DesktopBridge {
  private address: DesktopAddress | null = null;
  private update: DesktopUpdateState = { kind: 'none' };
  private startup: DesktopStartupState = { kind: 'starting' };

  constructor(private readonly deps: DesktopBridgeDependencies) {}

  /** The server's new address, or `null` while it is down. */
  setAddress(address: DesktopAddress | null): void {
    this.address = address;
    this.deps.send(DESKTOP_ADDRESS_CHANNEL, address);
  }

  /** What the renderer shows until the server runs. */
  setStartup(startup: DesktopStartupState): void {
    this.startup = startup;
    this.deps.send(DESKTOP_STARTUP_CHANNEL, startup);
  }

  setUpdate(update: DesktopUpdateState): void {
    this.update = update;
    this.deps.send(DESKTOP_UPDATE_CHANNEL, update);
  }

  /** What a renderer reads when it starts; `null` for a page that is not the renderer. */
  init(sender: DesktopSender): DesktopInit | null {
    return this.trusts(sender)
      ? { version: this.deps.version, address: this.address, update: this.update, startup: this.startup, language: this.deps.language() }
      : null;
  }

  restartToUpdate(sender: DesktopSender): void {
    if (this.trusts(sender) && this.update.kind === 'ready') {
      this.deps.restartToUpdate();
    }
  }

  /** Opens an http or https address in the system browser, and nothing else. */
  openExternal(sender: DesktopSender, url: unknown): void {
    if (this.trusts(sender) && typeof url === 'string' && URL.canParse(url) && ['http:', 'https:'].includes(new URL(url).protocol)) {
      this.deps.openExternal(url);
    }
  }

  startupAction(sender: DesktopSender, action: unknown): void {
    if (this.trusts(sender)) {
      this.deps.startupAction(action);
    }
  }

  /** The folder the person chooses in the system's dialog, checked; `null` for none, and for a page that is not the renderer. */
  async chooseFolder(sender: DesktopSender, startAt: unknown): Promise<string | null> {
    if (!this.trusts(sender)) {
      return null;
    }
    return await this.deps.chooseFolder(typeof startAt === 'string' ? startAt : '') ?? null;
  }

  /** Keeps the language the person chose in the interface; anything but a supported language is dropped. */
  setLanguage(sender: DesktopSender, language: unknown): void {
    if (this.trusts(sender) && isSupportedLanguage(typeof language === 'string' ? language : null)) {
      this.deps.setLanguage(language as UiLanguage);
    }
  }

  connected(sender: DesktopSender): void {
    if (this.trusts(sender)) {
      this.deps.connected();
    }
  }

  private trusts({ pageUrl, contentsId }: DesktopSender): boolean {
    const origin = originOf(pageUrl);
    return this.deps.isWindowContents(contentsId) && origin !== undefined && this.deps.origins.includes(origin);
  }
}
