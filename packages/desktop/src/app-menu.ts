import type { Translate } from './i18n/translator.js';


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
  translate: Translate;
};

const SEPARATOR: AppMenuItem = { type: 'separator' };

/**
 * The application menu: the standard edit, view and window items, and on macOS the application menu first. Every item
 * keeps its role, which gives it its behavior and shortcut, and carries its label, so the menu follows the language of
 * the app rather than the system's.
 */
export function buildAppMenu({ platform, development, toggleReactGrab, translate: t }: AppMenuOptions): AppMenuItem[] {
  const app: AppMenuItem = {
    label: 'ARC',
    submenu: [
      { role: 'about', label: t('menu.app.about') },
      SEPARATOR,
      { role: 'services', label: t('menu.app.services') },
      SEPARATOR,
      { role: 'hide', label: t('menu.app.hide') },
      { role: 'hideOthers', label: t('menu.app.hideOthers') },
      { role: 'unhide', label: t('menu.app.showAll') },
      SEPARATOR,
      { role: 'quit', label: t('menu.app.quit') },
    ],
  };
  const edit: AppMenuItem = {
    label: t('menu.edit.title'),
    submenu: [
      { role: 'undo', label: t('menu.edit.undo') },
      { role: 'redo', label: t('menu.edit.redo') },
      SEPARATOR,
      { role: 'cut', label: t('menu.edit.cut') },
      { role: 'copy', label: t('menu.edit.copy') },
      { role: 'paste', label: t('menu.edit.paste') },
      { role: 'selectAll', label: t('menu.edit.selectAll') },
    ],
  };
  const view: AppMenuItem[] = [
    { role: 'reload', label: t('menu.viewItems.reload') },
    { role: 'forceReload', label: t('menu.viewItems.forceReload') },
    { role: 'toggleDevTools', label: t('menu.viewItems.toggleDevTools') },
    SEPARATOR,
    { role: 'resetZoom', label: t('menu.viewItems.resetZoom') },
    { role: 'zoomIn', label: t('menu.viewItems.zoomIn') },
    { role: 'zoomOut', label: t('menu.viewItems.zoomOut') },
    SEPARATOR,
    { role: 'togglefullscreen', label: t('menu.viewItems.toggleFullscreen') },
    ...(development ? [SEPARATOR, { label: t('menu.toggleReactGrab'), click: toggleReactGrab }] : []),
  ];
  const window: AppMenuItem = {
    label: t('menu.window.title'),
    submenu: [
      { role: 'minimize', label: t('menu.window.minimize') },
      { role: 'zoom', label: t('menu.window.zoom') },
      ...(platform === 'darwin' ? [SEPARATOR, { role: 'front', label: t('menu.window.front') }] : []),
      { role: 'close', label: t('menu.window.close') },
    ],
  };
  return [...(platform === 'darwin' ? [app] : []), edit, { label: t('menu.view'), submenu: view }, window];
}
