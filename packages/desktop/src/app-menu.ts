export type AppMenuItem = {
  role?: string;
  label?: string;
  type?: 'separator';
  submenu?: AppMenuItem[];
  click?: () => void;
};

export type AppMenuOptions = {
  platform: NodeJS.Platform;
  /** The app runs from source, where the View menu offers the development tools. */
  development: boolean;
  toggleReactGrab(): void;
};

/** The application menu: the standard edit, view and window roles, and on macOS the application menu first. */
export function buildAppMenu({ platform, development, toggleReactGrab }: AppMenuOptions): AppMenuItem[] {
  const view: AppMenuItem[] = [
    { role: 'reload' },
    { role: 'forceReload' },
    { role: 'toggleDevTools' },
    { type: 'separator' },
    { role: 'resetZoom' },
    { role: 'zoomIn' },
    { role: 'zoomOut' },
    { type: 'separator' },
    { role: 'togglefullscreen' },
    ...(development ? [{ type: 'separator' as const }, { label: 'Toggle React Grab', click: toggleReactGrab }] : []),
  ];
  return [
    ...(platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { role: 'editMenu' },
    { label: 'View', submenu: view },
    { role: 'windowMenu' },
  ];
}
