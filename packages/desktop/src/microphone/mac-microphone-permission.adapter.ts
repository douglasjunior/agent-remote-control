import { type IMicrophonePermission, type MicrophoneState, permissionOf, type SystemMicrophoneStatus } from './microphone-permission.port.js';


/** Electron's `systemPreferences` on macOS. */
export interface IMacMicrophone {
  status(): SystemMicrophoneStatus;
  /** Shows macOS's question; resolves with the person's answer. */
  ask(): Promise<boolean>;
}

const PRIVACY_SETTINGS = 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone';

/**
 * macOS gives the app the microphone only once the person allowed it, and without that permission a recording is
 * silence rather than an error, which speech recognition turns into a made-up word. While nothing is decided, the app
 * asks before the page records; a refusal denies the page's request.
 */
export class MacMicrophonePermission implements IMicrophonePermission {
  readonly system = 'macos';
  readonly opensSettings = true;

  constructor(private readonly macOS: IMacMicrophone, private readonly openExternal: (address: string) => void) {}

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
