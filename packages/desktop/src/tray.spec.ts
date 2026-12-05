import { createTray, ITray, TrayMenuItem } from './tray.js';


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
  createTray(tray, {
    open: () => calls.push('open'),
    openOnAnotherDevice: () => calls.push('share'),
    openProjectsFolder: () => calls.push('open folder'),
    changeProjectsFolder: () => calls.push('change folder'),
    quit: () => calls.push('quit'),
  });
  return { calls, menu, click };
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
});
