import { Bootstrap, BootstrapDependencies, IDesktopDialogs } from './bootstrap.js';
import { Preferences } from './preferences.js';
import { IFolderFileSystem, ProjectsFolder } from './projects-folder.js';
import { PortPicker } from './server/port-picker.js';
import { SupervisorEvent } from './server/server-supervisor.js';
import { ManualTimers } from './server/testing/fake-server-process.js';
import { ServerAddress } from './windows/main-window.js';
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

function create(preferences: { port?: number; projectsFolder?: string } = {}) {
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
  const shown: { address: ServerAddress; path?: string }[] = [];
  const followed: ServerAddress[] = [];
  let forgotten = 0;
  const sent: unknown[] = [];
  const opened: string[] = [];
  const notified: unknown[] = [];
  const fatal: unknown[] = [];
  const busyPorts = new Set<number>();
  const timers = new ManualTimers();
  let asked = 0;
  let onAsk: (count: number) => void = () => undefined;
  let listener: (event: SupervisorEvent) => void = () => undefined;
  const dependencies: BootstrapDependencies = {
    preferences: prefs,
    folders,
    ports: new PortPicker(async port => !busyPorts.has(port), () => '127.0.0.1'),
    supervisor: {
      subscribe: (next) => {
        listener = next;
      },
      start: () => calls.push('start'),
      retry: () => calls.push('retry'),
      restart: async () => {
        calls.push('restart');
      },
      send: message => sent.push(message),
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
      show: async (address, path) => {
        shown.push({ address, path });
      },
      follow: async (address) => {
        followed.push(address);
      },
      forget: () => {
        forgotten++;
      },
    },
    dialogs,
    notifications: { notify: message => notified.push(message) },
    output: { last: () => ['last line'] },
    openPath: path => opened.push(path),
    logsDir: '/data/logs',
    reportFatal: error => fatal.push(error),
    timers,
  };
  const bootstrap = new Bootstrap(dependencies);
  return {
    bootstrap, dependencies, prefs, fileSystem, dialogs, answers, states, calls, shown, followed, forgotten: () => forgotten, sent, opened, notified, fatal, busyPorts, timers,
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
  it('should start the server on the saved folder and port without asking anything', async () => {
    const { bootstrap, fileSystem, states, calls } = create({ projectsFolder: '/projects', port: 4400 });
    fileSystem.directories.add('/projects');

    await bootstrap.run();

    expect(states).toEqual([{ kind: 'starting' }]);
    expect(calls).toEqual(['start']);
  });

  it('should ask for the folder on the first launch and save the suggested one and the first free port', async () => {
    const { bootstrap, prefs, answers, states, calls, busyPorts } = create();
    busyPorts.add(4317);
    answers.push('use-suggested');

    await bootstrap.run();

    expect(states[0]).toEqual({ kind: 'choose-folder', suggested: '/home/ana/ARC Projects', message: undefined });
    expect(prefs.get()).toEqual({ projectsFolder: '/home/ana/ARC Projects', port: 4318, lanAccess: false, prereleases: false });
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
    const { bootstrap, fileSystem, answers, states, calls, whenAsked } = create({ projectsFolder: '/mnt/drive/p', port: 4400 });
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
    const { bootstrap, prefs, answers, states } = create({ projectsFolder: '/mnt/drive/p', port: 4400 });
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
      first: async () => {
        throw error;
      },
    } as unknown as PortPicker;

    await bootstrap.run();

    expect(fatal).toEqual([error]);
  });
});

describe('Bootstrap server events', () => {
  it('should hide the splash and show the window signed in when the server is ready', async () => {
    const { emit, calls, shown, prefs } = create({ port: 4317 });

    await emit(READY);

    expect(calls).toEqual(['hide']);
    expect(shown).toEqual([{ address: { port: 4317, token: 'tok' }, path: undefined }]);
    expect(prefs.get().port).toBe(4317);
  });

  it('should hand a notify message to the notifications', async () => {
    const { emit, notified } = create({ port: 4317 });
    const message = { type: 'notify', title: 'Question', body: 'Pick one', conversationId: 'c1' } as const;

    await emit(message);

    expect(notified).toEqual([message]);
  });

  it('should follow a restarted server with its new port and keep the port it listens on', async () => {
    const { emit, followed, prefs } = create({ port: 4317 });
    await emit(READY);

    await emit({ ...READY, port: 4500, token: 't2' });

    expect(followed).toEqual([{ port: 4500, token: 't2' }]);
    expect(prefs.get().port).toBe(4500);
  });

  it('should save a free port, say so and send it to the server when the port is in use', async () => {
    const { emit, states, sent, prefs, busyPorts } = create({ port: 4317 });
    busyPorts.add(4318);

    await emit({ type: 'portInUse', port: 4317 });

    expect(prefs.get().port).toBe(4319);
    expect(states).toEqual([{ kind: 'starting', note: 'Another program uses port 4317. ARC is switching to port 4319.' }]);
    expect(sent).toEqual([{ type: 'setting', key: 'PORT', value: 4319 }]);
  });

  it('should restart the server itself when it does not answer the port setting', async () => {
    const { emit, timers, calls } = create({ port: 4317 });

    await emit({ type: 'portInUse', port: 4317 });
    expect(timers.delays).toEqual([20_000]);
    timers.fire();

    await rs.waitFor(() => expect(calls).toEqual(['restart']));
  });

  it('should not restart the server when it answers the port setting, or on a second one in a row', async () => {
    const { emit, timers, calls } = create({ port: 4317 });

    await emit({ type: 'portInUse', port: 4317 });
    await emit({ type: 'portInUse', port: 4318 });
    expect(timers.pending.size).toBe(1);
    await emit(READY);

    expect(timers.pending.size).toBe(0);
    expect(calls).not.toContain('restart');
  });

  it('should report a failed restart by the watchdog as fatal', async () => {
    const { emit, timers, fatal, dependencies } = create({ port: 4317 });
    dependencies.supervisor.restart = async () => {
      throw new Error('stuck');
    };

    await emit({ type: 'portInUse', port: 4317 });
    timers.fire();

    await rs.waitFor(() => expect(fatal).toHaveLength(1));
  });

  it('should drop the port setting watchdog when the app closes', async () => {
    const { bootstrap, emit, timers, calls } = create({ port: 4317 });
    await emit({ type: 'portInUse', port: 4317 });
    expect(timers.pending.size).toBe(1);

    bootstrap.close();
    bootstrap.close();

    expect(timers.pending.size).toBe(0);
    expect(calls).not.toContain('restart');
  });

  it('should show the splash window and forget the address when the server crashes', async () => {
    const { bootstrap, emit, states, shown, followed, forgotten } = create({ port: 4317 });
    await emit(READY);

    await emit({ type: 'down' });
    await bootstrap.openWindow();

    expect(forgotten()).toBe(1);
    expect(states).toEqual([{ kind: 'starting', note: 'ARC stopped unexpectedly. Restarting…' }]);
    expect(shown).toHaveLength(1);
    await emit({ ...READY, port: 4500 });
    expect(followed).toEqual([{ port: 4500, token: 'tok' }]);
  });

  it('should forget the address when the server keeps failing', async () => {
    const { bootstrap, emit, answers, shown, timers, forgotten } = create({ port: 4317 });
    answers.push('try-again');
    await emit(READY);
    await emit({ type: 'portInUse', port: 4317 });

    await emit({ type: 'failed' });
    await bootstrap.openWindow();

    expect(forgotten()).toBe(1);
    expect(shown).toHaveLength(1);
    expect(timers.pending.size).toBe(0);
  });

  it('should show the last output when the server keeps failing, open the logs and try again', async () => {
    const { emit, answers, states, opened, calls } = create();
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
  });

  it('should ignore the messages the app does not act on yet', async () => {
    const { emit, calls, states } = create();

    await emit({ type: 'wayIn', lanUrl: 'http://192.168.0.2:4317' });

    expect(calls).toEqual([]);
    expect(states).toEqual([]);
  });

  it('should report a failure while handling an event as fatal', async () => {
    const { emit, fatal, dependencies } = create({ port: 4317 });
    dependencies.mainWindow = {
      show: async () => {
        throw new Error('no window');
      },
      follow: async () => undefined,
      forget: () => undefined,
    };

    await emit(READY);

    expect(fatal).toHaveLength(1);
  });
});

describe('Bootstrap window and tray actions', () => {
  it('should show the window on a path once the server is ready, and do nothing before', async () => {
    const { bootstrap, emit, shown } = create({ port: 4317 });
    await bootstrap.openWindow('/?share=1');
    expect(shown).toEqual([]);

    await emit(READY);
    await bootstrap.openWindow('/?share=1');

    expect(shown.at(-1)).toEqual({ address: { port: 4317, token: 'tok' }, path: '/?share=1' });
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
      const fixture = create({ projectsFolder: '/projects', port: 4317 });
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
