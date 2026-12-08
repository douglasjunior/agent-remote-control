export type AppUpdateEvent =
  | { kind: 'available'; version: string }
  | { kind: 'downloaded'; version: string }
  | { kind: 'error'; message: string };

/**
 * How a newer version reaches the installation: `none` for the app run from source and for installations that cannot
 * replace themselves, `download` for one that downloads the version and installs it on a restart, `store` for a
 * Microsoft Store package, which the Store installs.
 */
export type AppUpdateDelivery = 'none' | 'download' | 'store';

/** A newer version of the installed app: found, then installed the way its delivery allows. */
export interface IAppUpdatePort {
  readonly delivery: AppUpdateDelivery;
  onEvent(listener: (event: AppUpdateEvent) => void): void;
  /** Looks for a newer version. An `available` event follows when there is one. */
  check(): Promise<void>;
  /** Downloads the version the last check found (`download` delivery). A `downloaded` event follows. */
  download(): Promise<void>;
  /** `download`: quits the app and installs the downloaded version. `store`: opens the app's page in the Store. */
  install(): Promise<void>;
}
