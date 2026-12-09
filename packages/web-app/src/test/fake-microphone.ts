import type { IMicrophoneAccess, MicrophoneBlocked, MicrophonePermission } from '../host/app-host.js';


/** A microphone whose permission the spec sets; a refused start points at the browser, as on a browser page. */
export class FakeMicrophone implements IMicrophoneAccess {
  state: MicrophonePermission = { state: 'ready' };
  async permission(): Promise<MicrophonePermission> {
    return this.state;
  }

  async refusal(): Promise<MicrophoneBlocked | null> {
    return { state: 'blocked', place: 'browser' };
  }
}
