import type { MicrophoneState } from './microphone-permission.port.js';


/** What `systemPreferences.getMediaAccessStatus('microphone')` says on macOS and Windows. */
export type SystemMicrophoneStatus = 'not-determined' | 'granted' | 'denied' | 'restricted' | 'unknown';

/** Electron's `systemPreferences` for the microphone; `ask` exists on macOS only. */
export interface ISystemPreferencesMicrophone {
  status(): SystemMicrophoneStatus;
  /** Shows macOS's question; resolves with the person's answer. */
  ask(): Promise<boolean>;
}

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
