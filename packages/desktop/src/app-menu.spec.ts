import { buildAppMenu } from './app-menu.js';


const toggleReactGrab = () => undefined;
const viewOf = (menu: ReturnType<typeof buildAppMenu>) => menu.find(item => item.label === 'View')!.submenu!;

describe('buildAppMenu', () => {
  it('should keep the standard edit, view and window roles, and the application menu first on macOS', () => {
    const menu = buildAppMenu({ platform: 'darwin', development: false, toggleReactGrab });

    expect(menu.map(item => item.role ?? item.label)).toEqual(['appMenu', 'editMenu', 'View', 'windowMenu']);
    expect(viewOf(menu).map(item => item.role ?? item.type)).toEqual(['reload', 'forceReload', 'toggleDevTools', 'separator', 'resetZoom', 'zoomIn', 'zoomOut', 'separator', 'togglefullscreen']);
  });

  it('should leave out the application menu elsewhere', () => {
    const menu = buildAppMenu({ platform: 'linux', development: false, toggleReactGrab });

    expect(menu.map(item => item.role ?? item.label)).toEqual(['editMenu', 'View', 'windowMenu']);
  });

  it('should offer "Toggle React Grab" in the View menu of a development run only', () => {
    const calls: string[] = [];
    const development = viewOf(buildAppMenu({ platform: 'linux', development: true, toggleReactGrab: () => calls.push('toggle') }));
    const toggle = development.at(-1)!;

    toggle.click!();

    expect(toggle.label).toBe('Toggle React Grab');
    expect(calls).toEqual(['toggle']);
    expect(viewOf(buildAppMenu({ platform: 'linux', development: false, toggleReactGrab })).map(item => item.label)).not.toContain('Toggle React Grab');
  });
});
