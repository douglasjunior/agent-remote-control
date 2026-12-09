import type { IArcDesktopApi } from '@agent-remote-control/protocol/desktop-api';

import type { IMicrophoneAccess, MicrophoneBlocked, MicrophonePermission } from './app-host.js';


/**
 * The microphone of the desktop app: the system's permission for the app, which the main process reads and owns, with
 * the system it runs on and whether its settings open from the page. Only a refusal blocks: macOS asks the person itself
 * while nothing is decided, Windows when the recording starts, and Linux has no such permission.
 */
export class DesktopAppMicrophone implements IMicrophoneAccess {
  constructor(private readonly api: Pick<IArcDesktopApi, 'microphone' | 'openMicrophoneSettings'>) {}

  async permission(): Promise<MicrophonePermission> {
    const { state, system, opensSettings } = await this.api.microphone();
    const blocked: MicrophoneBlocked = {
      state: 'blocked',
      place: system,
      ...(opensSettings && { openSettings: () => this.api.openMicrophoneSettings() }),
    };
    return state === 'denied' ? blocked : { state: 'ready', refusal: blocked };
  }
}
