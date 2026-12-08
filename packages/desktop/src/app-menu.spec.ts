import { buildAppMenu } from './app-menu.js';
import { Translator } from './i18n/translator.js';


const toggleReactGrab = () => undefined;
const options = (language: 'en' | 'pt' | 'es' = 'en') => ({ development: false, toggleReactGrab, translate: new Translator(language).t });
const viewOf = (menu: ReturnType<typeof buildAppMenu>) => menu.find(item => item.label === 'View')!.submenu!;

describe('buildAppMenu', () => {
  it('should offer the edit, view and window menus, and the application menu first on macOS', () => {
    const menu = buildAppMenu({ platform: 'darwin', ...options() });

    expect(menu.map(item => item.label)).toEqual(['ARC', 'Edit', 'View', 'Window']);
    expect(menu[0].submenu!.map(item => item.role ?? item.type)).toEqual(['about', 'separator', 'services', 'separator', 'hide', 'hideOthers', 'unhide', 'separator', 'quit']);
    expect(viewOf(menu).map(item => item.role ?? item.type)).toEqual(['reload', 'forceReload', 'toggleDevTools', 'separator', 'resetZoom', 'zoomIn', 'zoomOut', 'separator', 'togglefullscreen']);
  });

  it('should leave out the application menu and bring-to-front elsewhere', () => {
    const menu = buildAppMenu({ platform: 'linux', ...options() });

    expect(menu.map(item => item.label)).toEqual(['Edit', 'View', 'Window']);
    expect(menu[2].submenu!.map(item => item.role)).toEqual(['minimize', 'zoom', 'close']);
    expect(buildAppMenu({ platform: 'darwin', ...options() })[3].submenu!.map(item => item.role ?? item.type)).toEqual(['minimize', 'zoom', 'separator', 'front', 'close']);
  });

  it('should label every item in the language in use while keeping its role', () => {
    const menu = buildAppMenu({ platform: 'linux', ...options('pt') });

    expect(menu.map(item => item.label)).toEqual(['Editar', 'Exibir', 'Janela']);
    expect(menu[0].submenu![0]).toEqual({ role: 'undo', label: 'Desfazer' });
    expect(buildAppMenu({ platform: 'linux', ...options('es') }).map(item => item.label)).toEqual(['Edición', 'Ver', 'Ventana']);
  });

  it('should offer "Toggle React Grab" in the View menu of a development run only', () => {
    const calls: string[] = [];
    const development = viewOf(buildAppMenu({ platform: 'linux', ...options(), development: true, toggleReactGrab: () => calls.push('toggle') }));
    const toggle = development.at(-1)!;

    toggle.click!();

    expect(toggle.label).toBe('Toggle React Grab');
    expect(calls).toEqual(['toggle']);
    expect(viewOf(buildAppMenu({ platform: 'linux', ...options() })).map(item => item.label)).not.toContain('Toggle React Grab');
  });
});
