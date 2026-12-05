import type { DesktopAddress, DesktopUpdateState, IArcDesktopApi } from '@agent-remote-control/protocol/desktop-api';


export type FakeDesktopApi = IArcDesktopApi & {
  readonly restarted: number;
  readonly opened: string[];
  readonly connected: number;
  changeAddress(address: DesktopAddress | null): void;
  navigate(path: string): void;
  changeUpdate(state: DesktopUpdateState): void;
};

/** A desktop bridge that keeps its state in memory and lets a spec push the events the main process would. */
export function fakeDesktopApi(initial: { address?: DesktopAddress | null; update?: DesktopUpdateState } = {}): FakeDesktopApi {
  let address = initial.address === undefined ? { url: 'ws://127.0.0.1:4317', token: 'desktop-token' } : initial.address;
  let update: DesktopUpdateState = initial.update ?? { kind: 'none' };
  const addressListeners = new Set<(address: DesktopAddress | null) => void>();
  const navigateListeners = new Set<(path: string) => void>();
  const updateListeners = new Set<(state: DesktopUpdateState) => void>();
  const subscribe = <T>(listeners: Set<(value: T) => void>, listener: (value: T) => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  const api = {
    version: '1.2.3',
    restarted: 0,
    opened: [] as string[],
    connected: 0,
    address: () => address,
    onAddressChange: (listener: (address: DesktopAddress | null) => void) => subscribe(addressListeners, listener),
    onNavigate: (listener: (path: string) => void) => subscribe(navigateListeners, listener),
    updateState: () => update,
    onUpdateState: (listener: (state: DesktopUpdateState) => void) => subscribe(updateListeners, listener),
    restartToUpdate: () => {
      api.restarted++;
    },
    openExternal: (url: string) => {
      api.opened.push(url);
    },
    reportConnected: () => {
      api.connected++;
    },
    changeAddress: (next: DesktopAddress | null) => {
      address = next;
      addressListeners.forEach(listener => listener(next));
    },
    navigate: (path: string) => navigateListeners.forEach(listener => listener(path)),
    changeUpdate: (next: DesktopUpdateState) => {
      update = next;
      updateListeners.forEach(listener => listener(next));
    },
  };
  return api;
}
