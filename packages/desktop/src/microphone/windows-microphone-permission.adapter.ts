import type { IMicrophonePermission, MicrophoneState } from './microphone-permission.port.js';
import { permissionOf, type SystemMicrophoneStatus } from './system-microphone-status.util.js';


const PRIVACY_SETTINGS = 'ms-settings:privacy-microphone';

/**
 * Windows' microphone access for desktop apps, which the person can turn off in the privacy settings. A refusal denies
 * the page's request; while nothing is decided, Windows asks by itself when the recording starts.
 */
export class WindowsMicrophonePermission implements IMicrophonePermission {
  readonly system = 'windows';

  constructor(private readonly status: () => SystemMicrophoneStatus, private readonly openExternal: (address: string) => void) {}

  current(): MicrophoneState {
    return permissionOf(this.status());
  }

  async allow(): Promise<boolean> {
    return this.current() !== 'denied';
  }

  openSettings(): void {
    this.openExternal(PRIVACY_SETTINGS);
  }
}
