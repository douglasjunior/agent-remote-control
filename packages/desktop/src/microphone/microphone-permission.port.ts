import type { DesktopMicrophone, DesktopSystem } from '@agent-remote-control/protocol/desktop-api';


export type MicrophoneState = DesktopMicrophone['state'];

/** The system's own permission for the app to use the microphone, on the system the app runs on. */
export interface IMicrophonePermission {
  readonly system: DesktopSystem;
  /** The permission now. */
  current(): MicrophoneState;
  /**
   * Whether the page's request for the microphone may be granted, asking the person first where the system asks the app
   * itself. Resolves `false` while the system refuses: a recording would then fail or, on macOS, be silence.
   */
  allow(): Promise<boolean>;
  /** Opens the system's microphone privacy settings; absent where no settings of the system hold the permission. */
  openSettings?(): void;
}
