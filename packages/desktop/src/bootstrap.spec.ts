import { Bootstrap, BootstrapDependencies, IDesktopDialogs } from './bootstrap.js';
import { Preferences } from './preferences.js';
import { IFolderFileSystem, ProjectsFolder } from './projects-folder.js';
import { SupervisorEvent } from './server/server-supervisor.js';
import { SplashAction, SplashState } from './windows/splash-window.js';


class FakeFolders implements IFolderFileSystem {
  directories = new Set<string>();
  unwritable = new Set<string>();

  async ensure(path: string) {
    this.directories.add(path);
  }

  async assertWritable(path: string) {
    if (this.unwritable.has(path)) {
      throw new Error('EACCES');
    }
  }

  async isDirectory(path: string) {
    return this.directories.has(path);
  }
}

class FakeDialogs implements IDesktopDialogs {
  picks: (string | undefined)[] = [];
  confirmations: boolean[] = [];
  problems: string[] = [];
  announced: string[] = [];
  opensOldFolder = false;

  async pickDirectory() {
    return this.picks.shift();
  }

  async confirmWarning() {
    return this.confirmations.shift() ?? false;
  }

  async showProblem(problem: string) {
    this.problems.push(problem);
  }

  async announceFolderChange(oldFolder: string) {
    this.announced.push(oldFolder);
    return this.opensOldFolder;
  }
}

function create(preferences: { projectsFolder?: string } = {}) {
  const files = {
    text: JSON.stringify(preferences),
    read() {
      return this.text;
    },
    write(text: string) {
      this.text = text;
    },
  };
  const prefs = new Preferences(files);
  const fileSystem = new FakeFolders();
  const folders = new ProjectsFolder({ platform: 'linux', home: '/home/ana', appFolders: [], fileSystem });
  const dialogs = new FakeDialogs();
  const answers: SplashAction[] = [];
  const states: SplashState[] = [];
  const calls: string[] = [];
  const shown: (string | undefined)[] = [];
  const addresses: unknown[] = [];
  const opened: string[] = [];
  const logged: string[] = [];
  const notified: unknown[] = [];
  const fatal: unknown[] = [];
  let picks = 0;
  let asked = 0;
  let onAsk: (count: number) => void = () => undefined;
  let listener: (event: SupervisorEvent) => void = () => undefined;
  const dependencies: BootstrapDependencies = {
    preferences: prefs,
    folders,
    ports: {
      pick: async () => {
        picks++;
        return 4300 + picks;
      },
    },
    supervisor: {
      subscribe: (next) => {
        listener = next;
      },
      start: () => calls.push('start'),
      retry: () => calls.push('retry'),
      restart: async () => {
        calls.push('restart');
      },
    },
    splash: {
      ask: async (state) => {
        states.push(state);
        asked++;
        onAsk(asked);
        const answer = answers.shift();
        if (!answer) {
          throw new Error('No answer queued for the splash window.');
        }
        return answer;
      },
      show: async (state) => {
        states.push(state);
      },
      hide: () => calls.push('hide'),
    },
    mainWindow: {
      show: async (path) => {
        shown.push(path);
      },
    },
    bridge: { setAddress: address => addresses.push(address) },
    dialogs,
    notifications: { notify: message => notified.push(message) },
    output: { last: () => ['last line'] },
    openPath: path => opened.push(path),
    logsDir: '/data/logs',
    log: text => logged.push(text),
    reportFatal: error => fatal.push(error),
  };
  const bootstrap = new Bootstrap(dependencies);
  return {
    bootstrap, dependencies, prefs, fileSystem, dialogs, answers, states, calls, shown, addresses, opened, logged, notified, fatal, picks: () => picks,
    whenAsked: (listener: (count: number) => void) => {
      onAsk = listener;
    },
    emit: async (event: SupervisorEvent) => {
      await (listener(event) as unknown as Promise<void>);
    },
  };
}

const READY = { type: 'ready', port: 4317, token: 'tok', wayIn: {} } as const;

describe('Bootstrap startup', () => {
  it('should pick a port and start the server on the saved folder without asking anything', async () => {
    const { bootstrap, fileSystem, states, calls, picks } = create({ projectsFolder: '/projects' });
    fileSystem.directories.add('/projects');

    await bootstrap.run();

    expect(states).toEqual([{ kind: 'starting' }]);
    expect(picks()).toBe(1);
    expect(calls).toEqual(['start']);
  });

  it('should ask for the folder on the first launch and save the suggested one', async () => {
    const { bootstrap, prefs, answers, states, calls } = create();
    answers.push('use-suggested');

    await bootstrap.run();

    expect(states[0]).toEqual({ kind: 'choose-folder', suggested: '/home/ana/ARC Projects', message: undefined });
    expect(prefs.get()).toEqual({ projectsFolder: '/home/ana/ARC Projects', lanAccess: false, prereleases: false, startAtLogin: false, trayNoticeShown: false });
    expect(calls).toEqual(['start']);
  });

  it('should let the person choose another folder and keep asking after a cancelled dialog', async () => {
    const { bootstrap, prefs, dialogs, answers } = create();
    answers.push('choose-folder', 'choose-folder');
    dialogs.picks.push(undefined, '/home/ana/Work');

    await bootstrap.run();

    expect(prefs.get().projectsFolder).toBe('/home/ana/Work');
  });

  it('should explain a folder that cannot be used and ask again', async () => {
    const { bootstrap, prefs, dialogs, answers, states } = create();
    answers.push('choose-folder', 'use-suggested');
    dialogs.picks.push('/Applications');

    await bootstrap.run();

    expect(states[1]).toMatchObject({ kind: 'choose-folder', message: expect.stringContaining('system folder') });
    expect(prefs.get().projectsFolder).toBe('/home/ana/ARC Projects');
  });

  it('should use a folder with a warning only when the person agrees', async () => {
    const { bootstrap, prefs, dialogs, answers } = create();
    answers.push('choose-folder', 'choose-folder');
    dialogs.picks.push('/home/ana/Dropbox/p', '/home/ana/Dropbox/q');
    dialogs.confirmations.push(false, true);

    await bootstrap.run();

    expect(prefs.get().projectsFolder).toBe('/home/ana/Dropbox/q');
  });

  it('should say a saved folder is missing, retry, and start once it is back', async () => {
    const { bootstrap, fileSystem, answers, states, calls, whenAsked } = create({ projectsFolder: '/mnt/drive/p' });
    answers.push('open-logs', 'try-again');
    whenAsked((count) => {
      if (count === 2) {
        fileSystem.directories.add('/mnt/drive/p');
      }
    });

    await bootstrap.run();

    expect(states.slice(0, 2)).toEqual([{ kind: 'missing-folder', folder: '/mnt/drive/p' }, { kind: 'missing-folder', folder: '/mnt/drive/p' }]);
    expect(calls).toEqual(['start']);
  });

  it('should offer another folder when the saved one is missing', async () => {
    const { bootstrap, prefs, answers, states } = create({ projectsFolder: '/mnt/drive/p' });
    answers.push('choose-folder', 'use-suggested');

    await bootstrap.run();

    expect(states[1]).toMatchObject({ kind: 'choose-folder' });
    expect(prefs.get().projectsFolder).toBe('/home/ana/ARC Projects');
  });

  it('should report a failure of the startup as fatal', async () => {
    const { bootstrap, dependencies, fatal, fileSystem } = create({ projectsFolder: '/projects' });
    fileSystem.directories.add('/projects');
    const error = new Error('probe broke');
    dependencies.ports = {
      pick: async () => {
        throw error;
      },
    };

    await bootstrap.run();

    expect(fatal).toEqual([error]);
  });
});

describe('Bootstrap server events', () => {
  it('should hide the splash, give the renderer the address and show the window when the server is ready', async () => {
    const { emit, calls, shown, addresses } = create();

    await emit(READY);

    expect(calls).toEqual(['hide']);
    expect(addresses).toEqual([{ url: 'ws://127.0.0.1:4317', token: 'tok' }]);
    expect(shown).toEqual([undefined]);
  });

  it('should hand a notify message to the notifications', async () => {
    const { emit, notified } = create();
    const message = { type: 'notify', title: 'Question', body: 'Pick one', conversationId: 'c1' } as const;

    await emit(message);

    expect(notified).toEqual([message]);
  });

  it('should show the window once and give the renderer the new address when the server restarts', async () => {
    const { emit, shown, addresses } = create();
    await emit(READY);

    await emit({ ...READY, port: 4500, token: 't2' });

    expect(shown).toHaveLength(1);
    expect(addresses).toEqual([{ url: 'ws://127.0.0.1:4317', token: 'tok' }, { url: 'ws://127.0.0.1:4500', token: 't2' }]);
  });

  it('should take the address from the renderer, pick another port and show the splash window when the server crashes', async () => {
    const { emit, states, shown, addresses, picks } = create();
    await emit(READY);

    await emit({ type: 'down' });

    expect(addresses.at(-1)).toBeNull();
    expect(picks()).toBe(1);
    expect(states).toEqual([{ kind: 'starting', note: 'ARC stopped unexpectedly. Restarting…' }]);
    expect(shown).toHaveLength(1);
    await emit({ ...READY, port: 4500 });
    expect(addresses.at(-1)).toEqual({ url: 'ws://127.0.0.1:4500', token: 'tok' });
    expect(shown).toHaveLength(1);
  });

  it('should take the address from the renderer when the server keeps failing', async () => {
    const { bootstrap, emit, answers, shown, addresses } = create();
    answers.push('try-again');
    await emit(READY);

    await emit({ type: 'failed' });
    await bootstrap.openWindow();

    expect(addresses.at(-1)).toBeNull();
    expect(shown).toHaveLength(1);
  });

  it('should show the last output when the server keeps failing, open the logs and try again on a fresh port', async () => {
    const { emit, answers, states, opened, calls, picks } = create();
    answers.push('open-logs', 'use-suggested', 'try-again');

    await emit({ type: 'failed' });
    await rs.waitFor(() => expect(calls).toEqual(['retry']));

    expect(states.filter(state => state.kind === 'error')).toEqual([
      { kind: 'error', lines: ['last line'] },
      { kind: 'error', lines: ['last line'] },
      { kind: 'error', lines: ['last line'] },
    ]);
    expect(states.at(-1)).toEqual({ kind: 'starting' });
    expect(opened).toEqual(['/data/logs']);
    expect(picks()).toBe(1);
  });

  it('should ignore the messages the app does not act on yet', async () => {
    const { emit, calls, states } = create();

    await emit({ type: 'wayIn', lanUrl: 'http://192.168.0.2:4317' });

    expect(calls).toEqual([]);
    expect(states).toEqual([]);
  });

  it('should report a failure while handling an event as fatal', async () => {
    const { emit, fatal, dependencies } = create();
    dependencies.mainWindow = {
      show: async () => {
        throw new Error('no window');
      },
    };

    await emit(READY);

    expect(fatal).toHaveLength(1);
  });
});

describe('Bootstrap window and tray actions', () => {
  it('should show the window on a path once the server is ready', async () => {
    const { bootstrap, emit, shown } = create();

    await emit(READY);
    await bootstrap.openWindow('/?share=1');

    expect(shown.at(-1)).toBe('/?share=1');
  });

  it('should open the requested path at the first ready when asked before the server runs', async () => {
    const { bootstrap, emit, shown } = create();

    await bootstrap.openWindow('/c/1');
    expect(shown).toEqual([]);
    await emit(READY);

    expect(shown).toEqual(['/c/1']);
  });

  it('should open a window requested while the server restarts once it is ready again', async () => {
    const { bootstrap, emit, shown } = create();
    await emit(READY);
    await emit({ type: 'down' });

    await bootstrap.openWindow('/c/2');
    await bootstrap.openWindow();
    expect(shown).toHaveLength(1);
    await emit({ ...READY, port: 4500 });
    await emit({ ...READY, port: 4501 });

    expect(shown).toEqual([undefined, '/c/2']);
  });

  it('should forget the address and show the splash window while the server restarts on request', async () => {
    const { emit, states, addresses, picks } = create();
    await emit(READY);

    await emit({ type: 'stopping' });

    expect(addresses.at(-1)).toBeNull();
    expect(states).toEqual([{ kind: 'starting', note: 'Restarting…' }]);
    expect(picks()).toBe(0);
  });

  it('should log the start, the ready server, the loaded window and the connected renderer', async () => {
    const { bootstrap, emit, logged, fileSystem } = create({ projectsFolder: '/projects' });
    fileSystem.directories.add('/projects');
    await bootstrap.run();
    await emit(READY);
    bootstrap.rendererConnected();

    expect(logged).toEqual(['Starting the server', 'Server ready on port 4317', 'Window loaded', 'Renderer connected to the server']);
    expect(logged.join()).not.toContain('tok');
  });

  it('should open the projects folder in the file manager when there is one', () => {
    const { bootstrap, opened } = create();
    bootstrap.openProjectsFolder();
    expect(opened).toEqual([]);

    const withFolder = create({ projectsFolder: '/projects' });
    withFolder.bootstrap.openProjectsFolder();
    expect(withFolder.opened).toEqual(['/projects']);
  });

  describe('changing the projects folder', () => {
    function change(chosen: string | undefined, check: Partial<{ confirm: boolean; opensOld: boolean }> = {}) {
      const fixture = create({ projectsFolder: '/projects' });
      fixture.dialogs.picks.push(chosen);
      fixture.dialogs.confirmations.push(check.confirm ?? false);
      fixture.dialogs.opensOldFolder = check.opensOld ?? false;
      return fixture;
    }

    it('should save the folder, restart the server on it and say the old projects stay', async () => {
      const { bootstrap, prefs, calls, dialogs, opened } = change('/home/ana/New', { opensOld: true });

      await bootstrap.changeProjectsFolder();

      expect(prefs.get().projectsFolder).toBe('/home/ana/New');
      expect(calls).toEqual(['restart']);
      expect(dialogs.announced).toEqual(['/projects']);
      expect(opened).toEqual(['/projects']);
    });

    it('should not open the old folder unless asked', async () => {
      const { bootstrap, opened } = change('/home/ana/New');

      await bootstrap.changeProjectsFolder();

      expect(opened).toEqual([]);
    });

    it('should do nothing when the dialog is cancelled or the same folder is chosen', async () => {
      for (const chosen of [undefined, '/projects']) {
        const { bootstrap, calls, prefs } = change(chosen);

        await bootstrap.changeProjectsFolder();

        expect(calls).toEqual([]);
        expect(prefs.get().projectsFolder).toBe('/projects');
      }
    });

    it('should show the problem of an unfit folder and keep the current one', async () => {
      const { bootstrap, calls, dialogs, prefs } = change('/Applications');

      await bootstrap.changeProjectsFolder();

      expect(dialogs.problems).toHaveLength(1);
      expect(calls).toEqual([]);
      expect(prefs.get().projectsFolder).toBe('/projects');
    });

    it('should use a folder with a warning only when the person agrees', async () => {
      const declined = change('/home/ana/Dropbox/p', { confirm: false });
      await declined.bootstrap.changeProjectsFolder();
      expect(declined.calls).toEqual([]);

      const accepted = change('/home/ana/Dropbox/p', { confirm: true });
      await accepted.bootstrap.changeProjectsFolder();
      expect(accepted.calls).toEqual(['restart']);
    });

    it('should not announce an old folder when there was none', async () => {
      const { bootstrap, dialogs, calls } = create();
      dialogs.picks.push('/home/ana/New');

      await bootstrap.changeProjectsFolder();

      expect(calls).toEqual(['restart']);
      expect(dialogs.announced).toEqual([]);
    });
  });
});
