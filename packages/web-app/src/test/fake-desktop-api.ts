import type { DesktopAddress, DesktopStartupAction, DesktopStartupState, DesktopUpdateState, IArcDesktopApi } from '@agent-remote-control/protocol/desktop-api';


export type FakeDesktopApi = IArcDesktopApi & {
  readonly restarted: number;
  readonly opened: string[];
  readonly connected: number;
  readonly actions: DesktopStartupAction[];
  /** The languages saved through `setLanguage`. */
  readonly languages: string[];
  /** The folders the dialog is opened at, and the answer of the next one. */
  readonly folderRequests: string[];
  nextFolder: string | null;
  changeStartup(state: DesktopStartupState): void;
  changeAddress(address: DesktopAddress | null): void;
  navigate(path: string): void;
  changeUpdate(state: DesktopUpdateState): void;
};

/** A desktop bridge that keeps its state in memory and lets a spec push the events the main process would. */
export function fakeDesktopApi(initial: { address?: DesktopAddress | null; update?: DesktopUpdateState; startup?: DesktopStartupState; language?: string | null } = {}): FakeDesktopApi {
  let address = initial.address === undefined ? { url: 'ws://127.0.0.1:4317', token: 'desktop-token' } : initial.address;
  let update: DesktopUpdateState = initial.update ?? { kind: 'none' };
  let startup: DesktopStartupState = initial.startup ?? { kind: 'ready' };
  let language = initial.language ?? null;
  const startupListeners = new Set<(state: DesktopStartupState) => void>();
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
    actions: [] as DesktopStartupAction[],
    languages: [] as string[],
    language: () => language,
    setLanguage: (next: string) => {
      language = next;
      api.languages.push(next);
    },
    folderRequests: [] as string[],
    nextFolder: null as string | null,
    chooseFolder: async (startAt: string) => {
      api.folderRequests.push(startAt);
      return api.nextFolder;
    },
    startupState: () => startup,
    onStartupState: (listener: (state: DesktopStartupState) => void) => subscribe(startupListeners, listener),
    startupAction: (action: DesktopStartupAction) => {
      api.actions.push(action);
    },
    changeStartup: (next: DesktopStartupState) => {
      startup = next;
      startupListeners.forEach(listener => listener(next));
    },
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
