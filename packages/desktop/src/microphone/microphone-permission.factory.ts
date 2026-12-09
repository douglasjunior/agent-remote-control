import { LinuxMicrophonePermission } from './linux-microphone-permission.adapter.js';
import { MacMicrophonePermission } from './mac-microphone-permission.adapter.js';
import type { IMicrophonePermission } from './microphone-permission.port.js';
import type { ISystemPreferencesMicrophone } from './system-microphone-status.util.js';
import { WindowsMicrophonePermission } from './windows-microphone-permission.adapter.js';


export type MicrophonePermissionInputs = {
  platform: NodeJS.Platform;
  /** Electron's `systemPreferences`, read only on macOS and Windows. */
  system: ISystemPreferencesMicrophone;
  openExternal: (address: string) => void;
};

/** The microphone permission of the system the app runs on; every other system the app ships for is Linux. */
export function createMicrophonePermission({ platform, system, openExternal }: MicrophonePermissionInputs): IMicrophonePermission {
  switch (platform) {
    case 'darwin':
      return new MacMicrophonePermission(system, openExternal);
    case 'win32':
      return new WindowsMicrophonePermission(() => system.status(), openExternal);
    default:
      return new LinuxMicrophonePermission();
  }
}
