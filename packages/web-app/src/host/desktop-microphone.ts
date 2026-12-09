import type { DesktopMicrophone, IArcDesktopApi } from '@agent-remote-control/protocol/desktop-api';

import type { IMicrophoneAccess, MicrophoneBlocked, MicrophonePermission } from './app-host.js';


/**
 * The microphone of the desktop app: the system's permission for the app, which the main process reads and owns, with
 * the system it runs on and whether its settings open from the page. Only a refusal blocks: macOS asks the person itself
 * while nothing is decided, Windows when the recording starts, and Linux has no such permission.
 */
export class DesktopAppMicrophone implements IMicrophoneAccess {
  constructor(private readonly api: Pick<IArcDesktopApi, 'microphone' | 'openMicrophoneSettings'>) {}

  async permission(): Promise<MicrophonePermission> {
    const answer = await this.api.microphone();
    return answer?.state === 'denied' ? this.blocked(answer) : { state: 'ready' };
  }

  async refusal(): Promise<MicrophoneBlocked | null> {
    const answer = await this.api.microphone();
    return answer === null ? null : this.blocked(answer);
  }

  private blocked({ system, opensSettings }: DesktopMicrophone): MicrophoneBlocked {
    return { state: 'blocked', place: system, ...(opensSettings && { openSettings: () => this.api.openMicrophoneSettings() }) };
  }
}
