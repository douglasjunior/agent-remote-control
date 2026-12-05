import {
  DESKTOP_ADDRESS_CHANNEL,
  DESKTOP_UPDATE_CHANNEL,
  type DesktopAddress,
  type DesktopInit,
  type DesktopUpdateState,
} from '@agent-remote-control/protocol/desktop-api';

import { originOf } from './windows/origin.js';


export type DesktopBridgeDependencies = {
  version: string;
  /** The origins of the renderer: only a page there is answered. */
  origins: readonly string[];
  /** Sends a message to the renderer's preload script. */
  send(channel: string, payload: unknown): void;
  restartToUpdate(): void;
  openExternal(url: string): void;
};

/**
 * What the renderer may ask of the main process, and what the main process tells it: the server's address, the update
 * on offer, the links to open. Every request names the page it comes from, and a page outside the renderer's origins
 * (the preview's frames, an address the window was sent to) gets nothing.
 */
export class DesktopBridge {
  private address: DesktopAddress | null = null;
  private update: DesktopUpdateState = { kind: 'none' };

  constructor(private readonly deps: DesktopBridgeDependencies) {}

  /** The server's new address, or `null` while it is down. */
  setAddress(address: DesktopAddress | null): void {
    this.address = address;
    this.deps.send(DESKTOP_ADDRESS_CHANNEL, address);
  }

  setUpdate(update: DesktopUpdateState): void {
    this.update = update;
    this.deps.send(DESKTOP_UPDATE_CHANNEL, update);
  }

  /** What a renderer reads when it starts; `null` for a page that is not the renderer. */
  init(pageUrl: string): DesktopInit | null {
    return this.trusts(pageUrl) ? { version: this.deps.version, address: this.address, update: this.update } : null;
  }

  restartToUpdate(pageUrl: string): void {
    if (this.trusts(pageUrl) && this.update.kind === 'ready') {
      this.deps.restartToUpdate();
    }
  }

  /** Opens an http or https address in the system browser, and nothing else. */
  openExternal(pageUrl: string, url: unknown): void {
    if (this.trusts(pageUrl) && typeof url === 'string' && URL.canParse(url) && ['http:', 'https:'].includes(new URL(url).protocol)) {
      this.deps.openExternal(url);
    }
  }

  private trusts(pageUrl: string): boolean {
    const origin = originOf(pageUrl);
    return origin !== undefined && this.deps.origins.includes(origin);
  }
}
