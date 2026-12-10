import type { DesktopStartupAction, DesktopStartupState } from '@agent-remote-control/protocol/desktop-api';

import { Bootstrap, BootstrapDependencies, IDesktopDialogs } from './bootstrap.js';
import { Preferences } from './preferences.js';
import { IFolderFileSystem, ProjectsFolder } from './projects-folder.js';
import { SupervisorEvent } from './server/server-supervisor.js';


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

function create(preferences: { projectsFolder?: string } = {}, openedAtLogin = false) {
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
  const answers: Exclude<DesktopStartupAction, 'quit'>[] = [];
  const states: DesktopStartupState[] = [];
  const calls: string[] = [];
  const shown: (string | undefined)[] = [];
  const titleFolders: (string | undefined)[] = [];
  const addresses: unknown[] = [];
  const opened: string[] = [];
  const logged: string[] = [];
  const notified: unknown[] = [];
  const fatal: unknown[] = [];
  const portRequests: ('pick' | 'pickNew')[] = [];
  let portOf = (count: number) => 4300 + count;
  const reloads: string[] = [];
  let asked = 0;
  let onAsk: (count: number) => void = () => undefined;
  let listener: (event: SupervisorEvent) => void = () => undefined;
  const dependencies: BootstrapDependencies = {
    preferences: prefs,
    folders,
    ports: {
      pick: async () => {
        portRequests.push('pick');
        return portOf(portRequests.length);
      },
      pickNew: async () => {
        portRequests.push('pickNew');
        return portOf(portRequests.length);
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
    startup: {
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
      share: async () => {
        shown.push('share');
      },
      setFolder: folder => titleFolders.push(folder),
      reload: async () => {
        reloads.push('reload');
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
    openedAtLogin: () => openedAtLogin,
  };
  const bootstrap = new Bootstrap(dependencies);
  return {
    bootstrap, dependencies, prefs, fileSystem, dialogs, answers, states, calls, shown, addresses, opened, logged, titleFolders, notified, fatal, reloads, picks: () => portRequests.length, portRequests,
    portsAre: (next: (count: number) => number) => {
      portOf = next;
    },
    whenAsked: (listener: (count: number) => void) => {
      onAsk = listener;
    },
    emit: async (event: SupervisorEvent) => {
      await (listener(event) as unknown as Promise<void>);
    },
  };
}

const READY = { type: 'ready', port: 4317, token: 'tok' } as const;

describe('Bootstrap startup', () => {
  it('should show the window, pick a port and start the server on the saved folder without asking anything', async () => {
    const { bootstrap, fileSystem, states, calls, picks, shown } = create({ projectsFolder: '/projects' });
    fileSystem.directories.add('/projects');

    await bootstrap.run();

    expect(shown).toEqual([undefined]);
    expect(states).toEqual([{ kind: 'starting' }]);
    expect(picks()).toBe(1);
    expect(calls).toEqual(['start']);
  });

  it('should start in the tray without the window when opened at sign-in', async () => {
    const { bootstrap, fileSystem, calls, shown, logged } = create({ projectsFolder: '/projects' }, true);
    fileSystem.directories.add('/projects');

    await bootstrap.run();

    expect(shown).toEqual([]);
    expect(calls).toEqual(['start']);
    expect(logged).toEqual(['Opened at login, in the tray', 'Starting the server']);
  });

  it('should ask for a missing projects folder through the startup screen when opened at sign-in, without showing the window itself', async () => {
    const { bootstrap, answers, states, shown, calls } = create({}, true);
    answers.push('use-suggested');

    await bootstrap.run();

    expect(shown).toEqual([]);
    expect(states[0]).toEqual({ kind: 'choose-folder', suggested: '/home/ana/ARC Projects', problem: undefined });
    expect(calls).toEqual(['start']);
  });

  it('should load the page again when a later start picks another port, for the policy that names the port, and not when the port is the same', async () => {
    const { bootstrap, emit, fileSystem, reloads, portsAre } = create({ projectsFolder: '/projects' });
    fileSystem.directories.add('/projects');
    await bootstrap.run();
    expect(reloads).toEqual([]);

    portsAre(() => 4301);
    await emit({ type: 'down' });
    expect(reloads).toEqual([]);

    portsAre(() => 4999);
    await emit({ type: 'down' });
    expect(reloads).toEqual(['reload']);
  });

  it('should ask for the folder on the first launch and save the suggested one', async () => {
    const { bootstrap, prefs, answers, states, calls } = create();
    answers.push('use-suggested');

    await bootstrap.run();

    expect(states[0]).toEqual({ kind: 'choose-folder', suggested: '/home/ana/ARC Projects', problem: undefined });
    expect(prefs.get()).toEqual({ projectsFolder: '/home/ana/ARC Projects', startAtLogin: false, trayNoticeShown: false });
    expect(calls).toEqual(['start']);
  });

  it('should let the person choose another folder and keep asking after a cancelled dialog', async () => {
    const { bootstrap, prefs, dialogs, answers } = create();
    answers.push('choose-folder', 'choose-folder');
    dialogs.picks.push(undefined, '/home/ana/Work');

    await bootstrap.run();

    expect(prefs.get().projectsFolder).toBe('/home/ana/Work');
  });

  it('should show the saved folder in the title before the window opens, and the one chosen on the first launch', async () => {
    const saved = create({ projectsFolder: '/projects' });
    saved.fileSystem.directories.add('/projects');
    await saved.bootstrap.run();
    expect(saved.titleFolders).toEqual(['/projects']);

    const first = create();
    first.answers.push('use-suggested');
    await first.bootstrap.run();
    expect(first.titleFolders).toEqual([undefined, '/home/ana/ARC Projects']);
  });

  it('should explain a folder that cannot be used and ask again', async () => {
    const { bootstrap, prefs, dialogs, answers, states } = create();
    answers.push('choose-folder', 'use-suggested');
    dialogs.picks.push('/Applications');

    await bootstrap.run();

    expect(states[1]).toMatchObject({ kind: 'choose-folder', problem: 'systemFolder' });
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
      pickNew: async () => 1,
    };

    await bootstrap.run();

    expect(fatal).toEqual([error]);
  });
});

describe('Bootstrap server events', () => {
  it('should give the renderer the address and let it move on when the server is ready', async () => {
    const { emit, calls, shown, addresses } = create();

    await emit(READY);

    expect(calls).toEqual(['hide']);
    expect(addresses).toEqual([{ url: 'ws://127.0.0.1:4317', token: 'tok' }]);
    expect(shown).toEqual([]);
  });

  it('should hand a notify message to the notifications', async () => {
    const { emit, notified } = create();
    const message = { type: 'notify', kind: 'question', title: 'Question', body: 'Pick one', conversationId: 'c1' } as const;

    await emit(message);

    expect(notified).toEqual([message]);
  });

  it('should give the renderer the new address when the server restarts', async () => {
    const { emit, addresses } = create();
    await emit(READY);

    await emit({ ...READY, port: 4500, token: 't2' });

    expect(addresses).toEqual([{ url: 'ws://127.0.0.1:4317', token: 'tok' }, { url: 'ws://127.0.0.1:4500', token: 't2' }]);
  });

  it('should take the address from the renderer, pick the port again and show the starting screen when the server crashes', async () => {
    const { emit, states, addresses, portRequests } = create();
    await emit(READY);

    await emit({ type: 'down' });

    expect(addresses.at(-1)).toBeNull();
    expect(portRequests).toEqual(['pick']);
    expect(states).toEqual([{ kind: 'starting', note: 'stopped' }]);
    await emit({ ...READY, port: 4500 });
    expect(addresses.at(-1)).toEqual({ url: 'ws://127.0.0.1:4500', token: 'tok' });
  });

  it('should take the address from the renderer when the server keeps failing', async () => {
    const { emit, answers, addresses } = create();
    answers.push('try-again');
    await emit(READY);

    await emit({ type: 'failed' });

    expect(addresses.at(-1)).toBeNull();
  });

  it('should show the last output when the server keeps failing, open the logs and try again on a fresh port', async () => {
    const { emit, answers, states, opened, calls, portRequests } = create();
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
    expect(portRequests).toEqual(['pickNew']);
  });

  it('should take a new port when the server exits before it listens, since its port may be taken on another address', async () => {
    const { emit, portRequests } = create();

    await emit({ type: 'down' });
    await emit(READY);
    await emit({ type: 'down' });
    await emit({ type: 'down' });

    expect(portRequests).toEqual(['pickNew', 'pick', 'pickNew']);
  });

  it('should take a new port when the server restarted for its settings exits before it listens again', async () => {
    const { emit, portRequests } = create();
    await emit(READY);

    await emit({ type: 'stopping' });
    await emit({ type: 'down' });

    expect(portRequests).toEqual(['pickNew']);
  });

  it('should let the person choose another folder after the server keeps failing, then try again on it', async () => {
    const { emit, answers, dialogs, prefs, calls, states } = create({ projectsFolder: '/gone' });
    answers.push('choose-folder', 'use-suggested');
    dialogs.picks.push('/home/ana/Work');

    await emit({ type: 'failed' });
    await rs.waitFor(() => expect(calls).toEqual(['retry']));

    expect(prefs.get().projectsFolder).toBe('/home/ana/ARC Projects');
    expect(states.at(-1)).toEqual({ kind: 'starting' });
  });

  it('should open the logs from the missing folder screen without leaving it', async () => {
    const { bootstrap, fileSystem, answers, opened, whenAsked } = create({ projectsFolder: '/mnt/drive/p' });
    answers.push('open-logs', 'try-again');
    whenAsked((count) => {
      if (count === 2) {
        fileSystem.directories.add('/mnt/drive/p');
      }
    });

    await bootstrap.run();

    expect(opened).toEqual(['/data/logs']);
  });

  it('should report a failure while handling an event as fatal', async () => {
    const { emit, fatal, dependencies } = create();
    dependencies.bridge = {
      setAddress: () => {
        throw new Error('no bridge');
      },
    };

    await emit(READY);

    expect(fatal).toHaveLength(1);
  });
});

describe('Bootstrap window and tray actions', () => {
  it('should show the window, on a path when given, whether or not the server runs', async () => {
    const { bootstrap, emit, shown } = create();

    await bootstrap.openWindow('/c/1');
    await emit(READY);
    await bootstrap.openWindow();

    expect(shown).toEqual(['/c/1', undefined]);
  });

  it('should show the share dialog over the page of the window', async () => {
    const { bootstrap, shown } = create();

    await bootstrap.openShare();

    expect(shown).toEqual(['share']);
  });

  it('should forget the address and show the starting screen while the server restarts on request', async () => {
    const { emit, states, addresses, picks } = create();
    await emit(READY);

    await emit({ type: 'stopping' });

    expect(addresses.at(-1)).toBeNull();
    expect(states).toEqual([{ kind: 'starting', note: 'restarting' }]);
    expect(picks()).toBe(0);
  });

  it('should forget the address and show the closing screen while the server stops for good', async () => {
    const { emit, states, addresses, logged } = create();
    await emit(READY);

    await emit({ type: 'closing' });

    expect(addresses.at(-1)).toBeNull();
    expect(states).toEqual([{ kind: 'closing' }]);
    expect(logged.at(-1)).toBe('Server closing');
  });

  it('should log the start, the ready server, the loaded window and the connected renderer', async () => {
    const { bootstrap, emit, logged, fileSystem } = create({ projectsFolder: '/projects' });
    fileSystem.directories.add('/projects');
    await bootstrap.run();
    await emit(READY);
    bootstrap.rendererConnected();

    expect(logged).toEqual(['Window shown', 'Starting the server', 'Server ready on port 4317', 'Renderer connected to the server']);
    expect(logged.join()).not.toContain('tok');
  });

  it('should log when the server restarts, stops unexpectedly or keeps failing', async () => {
    const { emit, logged, answers } = create();
    answers.push('try-again');

    await emit({ type: 'stopping' });
    await emit({ type: 'down' });
    await emit({ type: 'failed' });

    expect(logged).toEqual(['Server restarting', 'Server stopped unexpectedly', 'Server failed to start after repeated restarts']);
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

    it('should show the new folder in the title', async () => {
      const { bootstrap, titleFolders } = change('/home/ana/New');

      await bootstrap.changeProjectsFolder();

      expect(titleFolders).toEqual(['/home/ana/New']);
    });

    it('should run the same change when the settings of the renderer ask for the projects folder', async () => {
      const { bootstrap, prefs, calls } = change('/home/ana/New');

      await bootstrap.changeSetting('WORKSPACE_DIR');

      expect(prefs.get().projectsFolder).toBe('/home/ana/New');
      expect(calls).toEqual(['restart']);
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
