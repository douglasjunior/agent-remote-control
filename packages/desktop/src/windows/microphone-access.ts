/** What `systemPreferences.getMediaAccessStatus('microphone')` says. */
export type MicrophoneStatus = 'not-determined' | 'granted' | 'denied' | 'restricted' | 'unknown';

/** The system's own permission for the app to use the microphone (Electron's `systemPreferences` on macOS). */
export interface ISystemMicrophone {
  status(): MicrophoneStatus;
  /** Shows the system's question; resolves with the person's answer. */
  ask(): Promise<boolean>;
}

/**
 * Whether the system lets the app record. macOS gives an app the microphone only once the person allowed it, and a
 * recording without that permission delivers silence rather than an error, which speech recognition turns into a
 * made-up word. So on macOS the system is asked first, and a refusal denies the page's request: the composer then says
 * the microphone was denied. Elsewhere the page's request is the only question.
 */
export class MicrophoneAccess {
  constructor(private readonly platform: NodeJS.Platform, private readonly system: ISystemMicrophone) {}

  async allow(): Promise<boolean> {
    if (this.platform !== 'darwin') {
      return true;
    }
    switch (this.system.status()) {
      case 'granted':
      case 'unknown':
        return true;
      case 'not-determined':
        return this.system.ask();
      default:
        return false;
    }
  }
}
