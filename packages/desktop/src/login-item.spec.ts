import { IAutostartFiles, LOGIN_ARGUMENT, LoginItem, LoginItemDependencies, openedAtLogin } from './login-item.js';


class MemoryFiles implements IAutostartFiles {
  written = new Map<string, string>();
  removed: string[] = [];

  write(path: string, text: string) {
    this.written.set(path, text);
  }

  remove(path: string) {
    this.removed.push(path);
  }
}

function create(overrides: Partial<LoginItemDependencies> = {}) {
  const files = new MemoryFiles();
  const system: unknown[] = [];
  const logged: string[] = [];
  const item = new LoginItem({
    platform: 'darwin',
    isPackaged: true,
    setSystemLoginItem: (enabled, args) => system.push({ enabled, args }),
    autostartFolder: '/home/ana/.config/autostart',
    files,
    executable: '/home/ana/Apps/ARC-x64.AppImage',
    log: text => logged.push(text),
    ...overrides,
  });
  return { item, files, system, logged };
}

describe('LoginItem', () => {
  it('should log one warning and become unavailable when the system refuses the login item', () => {
    const { item, logged } = create({
      setSystemLoginItem: () => {
        throw new Error('Operation not permitted');
      },
    });
    expect(item.available).toBe(true);

    item.apply(true);
    item.apply(false);

    expect(item.available).toBe(false);
    expect(logged).toEqual(['Start at login is unavailable: Operation not permitted']);
  });

  it('should log what is not an Error the same way', () => {
    const { item, logged } = create({
      setSystemLoginItem: () => {
        throw 'denied';
      },
    });

    item.apply(true);

    expect(logged).toEqual(['Start at login is unavailable: denied']);
  });

  it.each(['darwin', 'win32'] as const)('should set the login item of the system on %s', (platform) => {
    const { item, system, files } = create({ platform });

    item.apply(true);
    item.apply(false);

    expect(system).toEqual([{ enabled: true, args: ['--opened-at-login'] }, { enabled: false, args: ['--opened-at-login'] }]);
    expect(files.written.size).toBe(0);
  });

  it('should write an autostart entry that starts the app on Linux', () => {
    const { item, files, system } = create({ platform: 'linux' });

    item.apply(true);

    expect(system).toEqual([]);
    expect(files.written.get('/home/ana/.config/autostart/arc.desktop')).toBe([
      '[Desktop Entry]',
      'Type=Application',
      'Name=ARC',
      'Comment=Agent Remote Control',
      'Exec="/home/ana/Apps/ARC-x64.AppImage" --opened-at-login',
      'Terminal=false',
      'X-GNOME-Autostart-enabled=true',
      '',
    ].join('\n'));
  });

  it('should remove the autostart entry on Linux when the preference is off', () => {
    const { item, files } = create({ platform: 'linux' });

    item.apply(false);

    expect(files.removed).toEqual(['/home/ana/.config/autostart/arc.desktop']);
  });

  it.each(['darwin', 'linux'] as const)('should register nothing from source on %s', (platform) => {
    const { item, files, system } = create({ platform, isPackaged: false });

    item.apply(true);
    item.apply(false);

    expect(system).toEqual([]);
    expect(files.written.size + files.removed.length).toBe(0);
  });

  it('should be unavailable and register nothing in a Microsoft Store package', () => {
    const { item, system } = create({ platform: 'win32', windowsStore: true });

    item.apply(true);

    expect(item.available).toBe(false);
    expect(system).toEqual([]);
  });
});

describe('openedAtLogin', () => {
  it.each(['win32', 'linux'] as const)('should tell a start at sign-in by its argument on %s', (platform) => {
    expect(openedAtLogin(platform, ['ARC.exe', LOGIN_ARGUMENT], () => false)).toBe(true);
    expect(openedAtLogin(platform, ['ARC.exe'], () => true)).toBe(false);
  });

  it('should ask the system on macOS, whose login items start with no arguments', () => {
    expect(openedAtLogin('darwin', ['ARC'], () => true)).toBe(true);
    expect(openedAtLogin('darwin', ['ARC', LOGIN_ARGUMENT], () => false)).toBe(false);
  });
});
