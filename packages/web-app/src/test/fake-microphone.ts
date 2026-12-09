import type { IMicrophoneAccess, MicrophonePermission } from '../host/app-host.js';


/** A microphone whose permission the spec sets; a refused start points at the browser, as on a browser page. */
export class FakeMicrophone implements IMicrophoneAccess {
  state: MicrophonePermission = { state: 'ready', refusal: { state: 'blocked', place: 'browser' } };

  async permission(): Promise<MicrophonePermission> {
    return this.state;
  }
}
