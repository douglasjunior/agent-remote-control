export type TrayMenuItem = {
  label?: string;
  type?: 'separator';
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
  quit(): void;
};

/** The icon in the menu bar or the notification area, where ARC stays while its window is closed. */
export function createTray(tray: ITray, actions: TrayActions): void {
  tray.setToolTip('ARC');
  tray.setMenu([
    { label: 'Open ARC', click: actions.open },
    { label: 'Open on another device', click: actions.openOnAnotherDevice },
    {
      label: 'Projects folder',
      submenu: [
        { label: 'Open', click: actions.openProjectsFolder },
        { label: 'Change…', click: actions.changeProjectsFolder },
      ],
    },
    { type: 'separator' },
    { label: 'Quit ARC', click: actions.quit },
  ]);
  tray.onClick(actions.open);
}
