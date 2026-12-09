import type { IMicrophonePermission, MicrophoneState } from './microphone-permission.port.js';


/**
 * Linux has no permission of its own for an app's microphone: the page's request is the only question, and no settings
 * of the system hold one.
 */
export class LinuxMicrophonePermission implements IMicrophonePermission {
  readonly system = 'linux';

  current(): MicrophoneState {
    return 'unrestricted';
  }

  async allow(): Promise<boolean> {
    return true;
  }
}
