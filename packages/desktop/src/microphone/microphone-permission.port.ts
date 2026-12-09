import type { DesktopMicrophone, DesktopSystem } from '@agent-remote-control/protocol/desktop-api';


export type MicrophoneState = DesktopMicrophone['state'];

/** The system's own permission for the app to use the microphone, on the system the app runs on. */
export interface IMicrophonePermission {
  readonly system: DesktopSystem;
  /** Whether the system has settings that change the permission, which `openSettings` opens. */
  readonly opensSettings: boolean;
  /** The permission now. */
  current(): MicrophoneState;
  /**
   * Whether the page's request for the microphone may be granted, asking the person first where the system asks the app
   * itself. Resolves `false` while the system refuses: a recording would then fail or, on macOS, be silence.
   */
  allow(): Promise<boolean>;
  /** Opens the system's microphone privacy settings; called only where `opensSettings` is true. */
  openSettings(): void;
}

/** What `systemPreferences.getMediaAccessStatus('microphone')` says on macOS and Windows. */
export type SystemMicrophoneStatus = 'not-determined' | 'granted' | 'denied' | 'restricted' | 'unknown';

/** The permission a system status stands for; a status the system does not report leaves the page's request alone. */
export function permissionOf(status: SystemMicrophoneStatus): MicrophoneState {
  switch (status) {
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
