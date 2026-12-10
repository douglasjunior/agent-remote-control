import type { DesktopUpdateAction } from '@agent-remote-control/protocol/desktop-api';

import type { Translate } from './i18n/translator.js';


export type TrayMenuItem = {
  label?: string;
  type?: 'separator' | 'checkbox';
  checked?: boolean;
  enabled?: boolean;
  click?: () => void;
  submenu?: TrayMenuItem[];
};

export interface ITray {
  setToolTip(text: string): void;
  setMenu(items: TrayMenuItem[]): void;
  onClick(listener: () => void): void;
}

export type TrayActions = {
  open(): void;
  openOnAnotherDevice(): void;
  openProjectsFolder(): void;
  changeProjectsFolder(): void;
  /** The person turned "Start at login" on or off. */
  setStartAtLogin(enabled: boolean): void;
  quit(): void;
};

/**
 * The tray icon file in `dist/assets`. macOS tints a template image, which its `Template` suffix marks and which
 * Electron pairs with the `@2x` file; the other systems show the colored icon.
 */
export function trayIconFile(platform: NodeJS.Platform): string {
  return platform === 'darwin' ? 'trayTemplate.png' : 'tray.png';
}

/** The update `version` on offer and the action that installs it. */
export type TrayUpdateOffer = { action: DesktopUpdateAction; version: string; click: () => void };

export type TrayController = {
  /** Greys out the "Start at login" switch once the system refuses the login item. */
  setStartAtLoginAvailable(available: boolean): void;
  /** Puts the update's action at the top of the menu, or takes it away when there is none. */
  setUpdateOffer(offer: TrayUpdateOffer | undefined): void;
  /** Writes the menu again, for a change of language. */
  refresh(): void;
};

type TrayOptions = {
  startAtLogin: boolean;
  startAtLoginAvailable?: boolean;
  /** The version of the app, shown above "Quit". */
  version: string;
};

/** The icon in the menu bar or the notification area, where ARC stays while its window is closed. */
export function createTray(tray: ITray, actions: TrayActions, initial: TrayOptions, translate: Translate): TrayController {
  tray.setToolTip('ARC');
  let startAtLogin = initial.startAtLogin;
  let startAtLoginAvailable = initial.startAtLoginAvailable ?? true;
  let current: TrayUpdateOffer | undefined;
  const render = (offer?: TrayUpdateOffer) => {
    current = offer;
    tray.setMenu(menu(offer));
  };
  const offerLabel = ({ action, version }: TrayUpdateOffer): string => {
    const labels: Record<DesktopUpdateAction, string> = {
      restart: translate('tray.restartToUpdate', { version }),
      move: translate('tray.moveToApplications'),
      store: translate('tray.updateInStore', { version }),
    };
    return labels[action];
  };
  const menu = (offer?: TrayUpdateOffer): TrayMenuItem[] => [
    ...(offer ? [{ label: offerLabel(offer), click: offer.click }, { type: 'separator' as const }] : []),
    { label: translate('tray.open'), click: actions.open },
    { label: translate('tray.openOnAnotherDevice'), click: actions.openOnAnotherDevice },
    {
      label: translate('tray.projectsFolder'),
      submenu: [
        { label: translate('tray.openFolder'), click: actions.openProjectsFolder },
        { label: translate('tray.changeFolder'), click: actions.changeProjectsFolder },
      ],
    },
    {
      label: translate('tray.startAtLogin'),
      type: 'checkbox',
      checked: startAtLogin,
      enabled: startAtLoginAvailable,
      click: () => {
        startAtLogin = !startAtLogin;
        actions.setStartAtLogin(startAtLogin);
        render(current);
      },
    },
    { type: 'separator' },
    { label: translate('tray.version', { version: initial.version }), enabled: false },
    { label: translate('tray.quit'), click: actions.quit },
  ];
  render();
  tray.onClick(actions.open);
  return {
    setUpdateOffer: render,
    refresh: () => render(current),
    setStartAtLoginAvailable: (available) => {
      startAtLoginAvailable = available;
      render(current);
    },
  };
}
