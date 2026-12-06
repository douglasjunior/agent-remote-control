export type AppUpdateEvent =
  | { kind: 'available'; version: string }
  | { kind: 'downloaded'; version: string }
  | { kind: 'error'; message: string };

/** A newer version of the installed app: found on the release feed, downloaded, and installed on a restart. */
export interface IAppUpdatePort {
  /** False for the app run from source and for installations that cannot replace themselves. */
  readonly supported: boolean;
  onEvent(listener: (event: AppUpdateEvent) => void): void;
  /** Looks for a newer version. An `available` event follows when there is one. */
  check(): Promise<void>;
  /** Downloads the version the last check found. A `downloaded` event follows. */
  download(): Promise<void>;
  /** Quits the app and installs the downloaded version. */
  install(): void;
}
