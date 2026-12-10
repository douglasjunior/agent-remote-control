import { Translator } from './i18n/translator.js';
import { createTray, ITray, TrayMenuItem, trayIconFile } from './tray.js';


function create(startAtLogin = false, translator = new Translator('en')) {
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
    setStartAtLogin: enabled => calls.push(`login ${enabled}`),
    quit: () => calls.push('quit'),
  }, { startAtLogin, version: '1.4.2' }, translator.t);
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
  it('should offer open, share, the projects folder and quit, with the version of the app', () => {
    const { menu } = create();

    expect(menu.map(item => item.label ?? item.type)).toEqual(['Open ARC', 'Open on another device', 'Projects folder', 'Start at login', 'separator', 'Version 1.4.2', 'Quit ARC']);
    expect(menu[5]).toEqual({ label: 'Version 1.4.2', enabled: false });
    expect(menu[2].submenu?.map(item => item.label)).toEqual(['Open', 'Change…']);
  });

  it('should run the action of each item', () => {
    const { calls, menu } = create();

    menu[0].click!();
    menu[1].click!();
    menu[2].submenu![0].click!();
    menu[2].submenu![1].click!();
    menu[3].click!();
    menu[6].click!();

    expect(calls).toEqual(['tooltip ARC', 'open', 'share', 'open folder', 'change folder', 'login true', 'quit']);
  });

  it('should show "Start at login" as a switch that follows the person\'s choice', () => {
    const created = create(true);
    expect(created.menu[3]).toMatchObject({ label: 'Start at login', type: 'checkbox', checked: true });

    created.menu[3].click!();
    expect(created.menu[3].checked).toBe(false);
    created.menu[3].click!();

    expect(created.calls.slice(-2)).toEqual(['login false', 'login true']);
    expect(created.menu[3].checked).toBe(true);
  });

  it('should keep the update offer when the switch changes', () => {
    const created = create();
    created.controller.setUpdateOffer({ action: 'restart', version: '1.2.0', click: () => undefined });

    created.menu[5].click!();

    expect(created.menu[0].label).toBe('Restart to update (1.2.0)');
  });

  it('should offer to move the app to Applications before it can update', () => {
    const created = create();

    created.controller.setUpdateOffer({ action: 'move', version: '1.2.0', click: () => undefined });

    expect(created.menu[0].label).toBe('Move to Applications to update');
  });

  it('should send the person to the Microsoft Store when the Store installs the update', () => {
    const created = create();

    created.controller.setUpdateOffer({ action: 'store', version: '1.2.0', click: () => undefined });

    expect(created.menu[0].label).toBe('Update in the Microsoft Store (1.2.0)');
  });

  it('should write the menu again in the language in use when asked to refresh', () => {
    const translator = new Translator('en');
    const created = create(false, translator);
    created.controller.setUpdateOffer({ action: 'restart', version: '1.2.0', click: () => undefined });

    translator.setLanguage('pt');
    created.controller.refresh();

    expect(created.menu.map(item => item.label ?? item.type)).toEqual(['Reiniciar para atualizar (1.2.0)', 'separator', 'Abrir o ARC', 'Abrir em outro dispositivo', 'Pasta de projetos', 'Iniciar com o sistema', 'separator', 'Versão 1.4.2', 'Encerrar o ARC']);
  });

  it('should open the window when the icon is clicked', () => {
    const { calls, click } = create();

    click();

    expect(calls.at(-1)).toBe('open');
  });

  it('should show the update offer above the other items and take it away', () => {
    const created = create();

    created.controller.setUpdateOffer({ action: 'restart', version: '1.2.0', click: () => created.calls.push('update') });
    expect(created.menu.map(item => item.label ?? item.type).slice(0, 3)).toEqual(['Restart to update (1.2.0)', 'separator', 'Open ARC']);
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

  it('should grey out the login switch once the system refuses it, and enable it when it is available', () => {
    const fixture = create();
    const login = () => fixture.menu.find(item => item.label === 'Start at login');
    expect(login()?.enabled).toBe(true);

    fixture.controller.setStartAtLoginAvailable(false);
    expect(login()?.enabled).toBe(false);

    fixture.controller.setStartAtLoginAvailable(true);
    expect(login()?.enabled).toBe(true);
  });
});
