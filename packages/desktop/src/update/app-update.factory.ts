import { IAppUpdatePort } from './app-update.port.js';
import { ElectronUpdaterAppUpdateAdapter, IAutoUpdater } from './electron-updater-app-update.adapter.js';
import { UnsupportedAppUpdateAdapter } from './unsupported-app-update.adapter.js';


export type AppUpdateInputs = {
  isPackaged: boolean;
  platform: NodeJS.Platform;
  /** The path of the running AppImage (`APPIMAGE`), which only an AppImage has. */
  appImage?: string;
  allowPrerelease: boolean;
  /** Called only for an installation that updates: electron-updater reads the install's metadata when it loads. */
  createUpdater: () => IAutoUpdater;
};

/**
 * Updates need an installation that can replace itself: the app run from source cannot, and neither can a Linux
 * install outside an AppImage, such as the `deb` package, which the system's package manager updates.
 */
export function createAppUpdate(inputs: AppUpdateInputs): IAppUpdatePort {
  const replaceable = inputs.isPackaged && (inputs.platform !== 'linux' || Boolean(inputs.appImage));
  return replaceable
    ? new ElectronUpdaterAppUpdateAdapter(inputs.createUpdater(), inputs.allowPrerelease)
    : new UnsupportedAppUpdateAdapter();
}
