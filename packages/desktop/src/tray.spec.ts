import { createTray, ITray, TrayMenuItem, trayIconFile } from './tray.js';


function create() {
  const calls: string[] = [];
  let menu: TrayMenuItem[] = [];
  let click: () => void = () => undefined;
  const tray: ITray = {
    setToolTip: text => calls.push(`tooltip ${text}`),
    setMenu: (items) => {
      menu = items;
    },
    onClick: (listener) => {
      click = listener;
    },
  };
  const controller = createTray(tray, {
    open: () => calls.push('open'),
    openOnAnotherDevice: () => calls.push('share'),
    openProjectsFolder: () => calls.push('open folder'),
    changeProjectsFolder: () => calls.push('change folder'),
    quit: () => calls.push('quit'),
  });
  return {
    calls,
    get menu() {
      return menu;
    },
    click,
    controller,
  };
}

describe('createTray', () => {
  it('should offer open, share, the projects folder and quit', () => {
    const { menu } = create();

    expect(menu.map(item => item.label ?? item.type)).toEqual(['Open ARC', 'Open on another device', 'Projects folder', 'separator', 'Quit ARC']);
    expect(menu[2].submenu?.map(item => item.label)).toEqual(['Open', 'Change…']);
  });

  it('should run the action of each item', () => {
    const { calls, menu } = create();

    menu[0].click!();
    menu[1].click!();
    menu[2].submenu![0].click!();
    menu[2].submenu![1].click!();
    menu[4].click!();

    expect(calls).toEqual(['tooltip ARC', 'open', 'share', 'open folder', 'change folder', 'quit']);
  });

  it('should open the window when the icon is clicked', () => {
    const { calls, click } = create();

    click();

    expect(calls.at(-1)).toBe('open');
  });

  it('should show the update offer above the other items and take it away', () => {
    const created = create();

    created.controller.setUpdateOffer({ label: 'Restart to update', click: () => created.calls.push('update') });
    expect(created.menu.map(item => item.label ?? item.type).slice(0, 3)).toEqual(['Restart to update', 'separator', 'Open ARC']);
    created.menu[0].click!();
    created.controller.setUpdateOffer(undefined);

    expect(created.calls.at(-1)).toBe('update');
    expect(created.menu[0].label).toBe('Open ARC');
  });
});

describe('trayIconFile', () => {
  it('should use the template image on macOS and the colored icon elsewhere', () => {
    expect(trayIconFile('darwin')).toBe('trayTemplate.png');
    expect(trayIconFile('win32')).toBe('tray.png');
    expect(trayIconFile('linux')).toBe('tray.png');
  });
});
