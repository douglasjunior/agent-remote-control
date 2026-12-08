export interface ISingleInstanceHost {
  requestSingleInstanceLock(): boolean;
  quit(): void;
  onSecondInstance(listener: () => void): void;
}

/**
 * Only one ARC runs per user, because two servers would share one data folder. A second launch ends itself and the
 * running app shows its window again.
 */
export function claimSingleInstance(host: ISingleInstanceHost, showWindow: () => void): boolean {
  if (!host.requestSingleInstanceLock()) {
    host.quit();
    return false;
  }
  host.onSecondInstance(showWindow);
  return true;
}
