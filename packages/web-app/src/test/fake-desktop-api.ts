import type {
  DesktopAddress,
  DesktopChangeableSetting,
  DesktopMicrophone,
  DesktopSystem,
  DesktopStartupAction,
  DesktopStartupState,
  DesktopUpdateState,
  IArcDesktopApi,
} from '@agent-remote-control/protocol/desktop-api';


export type FakeDesktopApi = IArcDesktopApi & {
  readonly installs: number;
  readonly connected: number;
  readonly actions: DesktopStartupAction[];
  /** The languages saved through `setLanguage`. */
  readonly languages: string[];
  /** The settings the renderer asked the app to change. */
  readonly settingChanges: DesktopChangeableSetting[];
  /** The system's permission for the microphone that `microphone()` answers. */
  microphoneState: DesktopMicrophone['state'];
  /** How many times the page opened the microphone settings. */
  readonly microphoneSettingsOpened: number;
  changeStartup(state: DesktopStartupState): void;
  changeAddress(address: DesktopAddress | null): void;
  navigate(path: string): void;
  share(): void;
  changeUpdate(state: DesktopUpdateState): void;
};

/** A desktop bridge that keeps its state in memory and lets a spec push the events the main process would. */
export function fakeDesktopApi(initial: { address?: DesktopAddress | null; update?: DesktopUpdateState; startup?: DesktopStartupState; language?: string; system?: DesktopSystem; opensSettings?: boolean } = {}): FakeDesktopApi {
  let address = initial.address === undefined ? { url: 'ws://127.0.0.1:4317', token: 'desktop-token' } : initial.address;
  let update: DesktopUpdateState = initial.update ?? { kind: 'none' };
  let startup: DesktopStartupState = initial.startup ?? { kind: 'ready' };
  let language = initial.language ?? 'en';
  const startupListeners = new Set<(state: DesktopStartupState) => void>();
  const addressListeners = new Set<(address: DesktopAddress | null) => void>();
  const navigateListeners = new Set<(path: string) => void>();
  const shareListeners = new Set<() => void>();
  const updateListeners = new Set<(state: DesktopUpdateState) => void>();
  const subscribe = <T>(listeners: Set<(value: T) => void>, listener: (value: T) => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  const api = {
    installs: 0,
    connected: 0,
    actions: [] as DesktopStartupAction[],
    languages: [] as string[],
    language: () => language,
    setLanguage: (next: string) => {
      language = next;
      api.languages.push(next);
    },
    settingChanges: [] as DesktopChangeableSetting[],
    changeSetting: (key: DesktopChangeableSetting) => {
      api.settingChanges.push(key);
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
    onShare: (listener: () => void) => subscribe(shareListeners, listener),
    updateState: () => update,
    onUpdateState: (listener: (state: DesktopUpdateState) => void) => subscribe(updateListeners, listener),
    installUpdate: () => {
      api.installs++;
    },
    reportConnected: () => {
      api.connected++;
    },
    changeAddress: (next: DesktopAddress | null) => {
      address = next;
      addressListeners.forEach(listener => listener(next));
    },
    navigate: (path: string) => navigateListeners.forEach(listener => listener(path)),
    share: () => shareListeners.forEach(listener => listener()),
    changeUpdate: (next: DesktopUpdateState) => {
      update = next;
      updateListeners.forEach(listener => listener(next));
    },
    microphoneState: 'granted' as DesktopMicrophone['state'],
    microphone: async (): Promise<DesktopMicrophone> => ({
      state: api.microphoneState,
      system: initial.system ?? 'macos',
      opensSettings: initial.opensSettings ?? true,
    }),
    microphoneSettingsOpened: 0,
    openMicrophoneSettings: () => {
      api.microphoneSettingsOpened++;
    },
  };
  return api;
}
