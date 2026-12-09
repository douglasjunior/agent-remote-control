import type { IMicrophonePermission, MicrophoneState } from './microphone-permission.port.js';


/** Linux has no permission of its own for an app's microphone: the page's request is the only question. */
export class LinuxMicrophonePermission implements IMicrophonePermission {
  readonly system = 'linux';
  readonly opensSettings = false;

  current(): MicrophoneState {
    return 'unrestricted';
  }

  async allow(): Promise<boolean> {
    return true;
  }

  openSettings(): void {
    // `opensSettings` is false: no settings of the system hold such a permission.
  }
}
