import { IAppUpdatePort } from './app-update.port.js';
import { ElectronUpdaterAppUpdateAdapter, IAutoUpdater } from './electron-updater-app-update.adapter.js';
import { MicrosoftStoreAppUpdateAdapter, MicrosoftStoreAppUpdateDependencies } from './microsoft-store-app-update.adapter.js';
import { UnsupportedAppUpdateAdapter } from './unsupported-app-update.adapter.js';


export type AppUpdateInputs = {
  isPackaged: boolean;
  /** The package is a release build (`isReleaseBuild`); any other build keeps the version it was built with. */
  release: boolean;
  platform: NodeJS.Platform;
  /** The path of the running AppImage (`APPIMAGE`), which only an AppImage has. */
  appImage?: string;
  /** `process.windowsStore`: the app runs from a Microsoft Store (MSIX) package, which the Store updates. */
  windowsStore?: boolean;
  /** Called only for an installation that updates itself: electron-updater reads the install's metadata when it loads. */
  createUpdater: () => IAutoUpdater;
  store: MicrosoftStoreAppUpdateDependencies;
  /** Writes a line to the desktop log. */
  log: (text: string) => void;
};

/**
 * The app run from source gets no update, and neither does a build that is not a release (`isReleaseBuild`). A
 * Microsoft Store package gets the versions of the Store. Otherwise updates need an installation that can replace
 * itself, which on Linux only an AppImage can. An installation that gets none logs why.
 */
export function createAppUpdate(inputs: AppUpdateInputs): IAppUpdatePort {
  if (!inputs.isPackaged) {
    return updatesOff(inputs, 'the app runs from source');
  }
  if (!inputs.release) {
    return updatesOff(inputs, 'this build is not a release');
  }
  if (inputs.windowsStore) {
    return new MicrosoftStoreAppUpdateAdapter(inputs.store);
  }
  if (inputs.platform === 'linux' && !inputs.appImage) {
    return updatesOff(inputs, 'on Linux only an AppImage updates itself');
  }
  return new ElectronUpdaterAppUpdateAdapter(inputs.createUpdater(), inputs.log);
}

function updatesOff(inputs: AppUpdateInputs, reason: string): IAppUpdatePort {
  inputs.log(`Updates are off: ${reason}`);
  return new UnsupportedAppUpdateAdapter();
}
