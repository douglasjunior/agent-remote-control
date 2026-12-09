import type { DesktopMicrophone } from '@agent-remote-control/protocol/desktop-api';


/** What `systemPreferences.getMediaAccessStatus('microphone')` says. */
export type MicrophoneStatus = 'not-determined' | 'granted' | 'denied' | 'restricted' | 'unknown';

/** The system's own permission for the app to use the microphone (Electron's `systemPreferences`). */
export interface ISystemMicrophone {
  status(): MicrophoneStatus;
  /** Shows macOS's question (`askForMediaAccess` exists on macOS only); resolves with the person's answer. */
  ask(): Promise<boolean>;
}

/**
 * The systems whose own permission covers the app's microphone, with the address of their microphone privacy settings.
 * Linux has no such permission.
 */
const MICROPHONE_SETTINGS: Readonly<Partial<Record<NodeJS.Platform, string>>> = {
  darwin: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone',
  win32: 'ms-settings:privacy-microphone',
};

/**
 * The system's permission for the app to use the microphone, on macOS and Windows; Linux has none. A recording without
 * it delivers silence on macOS rather than an error, which speech recognition turns into a made-up word, so the page's
 * request is denied while the system refuses (the composer then says how to allow it). While nothing is decided, macOS
 * is asked first; Windows asks the app itself when the recording starts.
 */
export class MicrophoneAccess {
  constructor(
    private readonly platform: NodeJS.Platform,
    private readonly system: ISystemMicrophone,
    private readonly openExternal: (address: string) => void,
  ) {}

  async allow(): Promise<boolean> {
    switch (this.current()) {
      case 'denied':
        return false;
      case 'not-determined':
        return this.platform === 'darwin' ? this.system.ask() : true;
      default:
        return true;
    }
  }

  /** Opens the system's microphone privacy settings; nothing happens where the system has none. */
  openSettings(): void {
    const address = MICROPHONE_SETTINGS[this.platform];
    if (address !== undefined) {
      this.openExternal(address);
    }
  }

  current(): DesktopMicrophone {
    if (MICROPHONE_SETTINGS[this.platform] === undefined) {
      return 'unrestricted';
    }
    switch (this.system.status()) {
      case 'granted':
        return 'granted';
      case 'denied':
      case 'restricted':
        return 'denied';
      case 'not-determined':
        return 'not-determined';
      case 'unknown':
        return 'unrestricted';
    }
  }
}
