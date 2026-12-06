/**
 * The Chromium switches the app sets before it is ready. A run from source on macOS uses a mock keychain: the cookie
 * encryption key of the unsigned development binary is not worth a keychain prompt at every launch.
 */
export function chromiumSwitches(platform: NodeJS.Platform, isPackaged: boolean): string[] {
  return platform === 'darwin' && !isPackaged ? ['use-mock-keychain'] : [];
}
