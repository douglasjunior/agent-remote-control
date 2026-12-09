import type { IMicrophonePermission, MicrophoneState } from './microphone-permission.port.js';
import { type ISystemPreferencesMicrophone, permissionOf } from './system-microphone-status.util.js';


const PRIVACY_SETTINGS = 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone';

/**
 * macOS gives the app the microphone only once the person allowed it, and without that permission a recording is
 * silence rather than an error, which speech recognition turns into a made-up word. While nothing is decided, the app
 * asks before the page records; a refusal denies the page's request.
 */
export class MacMicrophonePermission implements IMicrophonePermission {
  readonly system = 'macos';

  constructor(private readonly macOS: ISystemPreferencesMicrophone, private readonly openExternal: (address: string) => void) {}

  current(): MicrophoneState {
    return permissionOf(this.macOS.status());
  }

  async allow(): Promise<boolean> {
    switch (this.current()) {
      case 'denied':
        return false;
      case 'not-determined':
        return this.macOS.ask();
      default:
        return true;
    }
  }

  openSettings(): void {
    this.openExternal(PRIVACY_SETTINGS);
  }
}
