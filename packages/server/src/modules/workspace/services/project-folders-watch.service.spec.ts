import { Logger } from '@nestjs/common';

import { StubFolderWatchPort } from '../testing/stub-folder-watch.port.js';
import { StubWorkspacePort } from '../testing/stub-workspace.port.js';

import { ProjectFoldersWatchService, WATCH_RETRY_FIRST_MS, WATCH_RETRY_MAX_MS } from './project-folders-watch.service.js';


function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

const FAILED = `project_folders_watch_failed: trying again, waiting up to ${WATCH_RETRY_MAX_MS} ms between tries`;

function useFakeClock(): void {
  rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
}

describe('ProjectFoldersWatchService', () => {
  let workspace: StubWorkspacePort;
  let folders: StubFolderWatchPort;
  let service: ProjectFoldersWatchService;
  let heard: (readonly string[])[];

  beforeEach(() => {
    workspace = new StubWorkspacePort(['shop']);
    folders = new StubFolderWatchPort();
    service = new ProjectFoldersWatchService(workspace, folders);
    heard = [];
    service.onChange((projects) => {
      heard.push(projects);
    });
  });

  afterEach(() => {
    service.onModuleDestroy();
    rs.useRealTimers();
    rs.restoreAllMocks();
  });

  it('should make sure the workspace directory exists, watch its entries and tell the first listing', async () => {
    await service.onModuleInit();

    expect(workspace.ensuredDirectories).toEqual(['/workspaces']);
    expect(folders.entryWatchers).toMatchObject([{ folder: '/workspaces', closed: false }]);
    expect(heard).toEqual([['shop']]);
  });

  it('should tell listeners the project folders when a folder appears or goes away, whoever made it', async () => {
    await service.onModuleInit();

    workspace.folders = ['klist', 'shop'];
    folders.triggerEntries('/workspaces');
    await rs.waitFor(() => expect(heard).toEqual([['shop'], ['klist', 'shop']]));

    workspace.folders = ['klist'];
    folders.triggerEntries('/workspaces');
    await rs.waitFor(() => expect(heard).toEqual([['shop'], ['klist', 'shop'], ['klist']]));
  });

  it('should stay quiet when an entry changed but the project folders did not', async () => {
    await service.onModuleInit();
    const listed = rs.spyOn(workspace, 'listProjectFolders');

    folders.triggerEntries('/workspaces');
    await rs.waitFor(() => expect(listed).toHaveBeenCalledTimes(1));
    workspace.folders = ['shop', 'blog'];
    folders.triggerEntries('/workspaces');

    await rs.waitFor(() => expect(heard).toEqual([['shop'], ['shop', 'blog']]));
  });

  it('should not miss a folder made while the first listing runs', async () => {
    const first = deferred<readonly string[]>();
    rs.spyOn(workspace, 'listProjectFolders').mockReturnValueOnce(first.promise);
    const started = service.onModuleInit();
    await rs.waitFor(() => expect(folders.entryWatchers).toHaveLength(1));

    workspace.folders = ['klist', 'shop'];
    folders.triggerEntries('/workspaces');
    first.resolve(['shop']);
    await started;

    await rs.waitFor(() => expect(heard).toEqual([['shop'], ['klist', 'shop']]));
  });

  it('should never let a slow listing overwrite a newer one', async () => {
    await service.onModuleInit();
    const slow = deferred<readonly string[]>();
    rs.spyOn(workspace, 'listProjectFolders').mockReturnValueOnce(slow.promise).mockResolvedValueOnce(['blog', 'shop']);

    folders.triggerEntries('/workspaces');
    folders.triggerEntries('/workspaces');
    slow.resolve(['old']);

    await rs.waitFor(() => expect(heard).toEqual([['shop'], ['old'], ['blog', 'shop']]));
  });

  it('should start even when the directory cannot be made or listed, and tell the folders once a change lists them', async () => {
    const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    rs.spyOn(workspace, 'ensureDirectory').mockRejectedValueOnce(new Error('EROFS'));
    rs.spyOn(workspace, 'listProjectFolders').mockRejectedValueOnce('denied');

    await service.onModuleInit();
    expect(error).toHaveBeenCalledWith('project_folders_directory_failed: EROFS');
    expect(error).toHaveBeenCalledWith('project_folders_list_failed: denied');

    folders.triggerEntries('/workspaces');
    await rs.waitFor(() => expect(heard).toEqual([['shop']]));
  });

  it('should make the workspace directory again and watch it anew after the first delay when it goes away or is replaced', async () => {
    useFakeClock();
    const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await service.onModuleInit();

    workspace.folders = [];
    folders.loseEntries('/workspaces');
    await rs.advanceTimersByTimeAsync(WATCH_RETRY_FIRST_MS - 1);
    expect(folders.entryWatchers).toHaveLength(1);
    await rs.advanceTimersByTimeAsync(1);
    expect(heard).toEqual([['shop'], []]);
    expect(warn.mock.calls).toEqual([[FAILED]]);
    expect(workspace.ensuredDirectories).toEqual(['/workspaces', '/workspaces']);
    expect(folders.entryWatchers.map(watcher => watcher.closed)).toEqual([true, false]);

    workspace.folders = ['klist'];
    folders.triggerEntries('/workspaces');
    await rs.waitFor(() => expect(heard).toEqual([['shop'], [], ['klist']]));
  });

  it('should not watch again once destroyed while the directory was being made again', async () => {
    useFakeClock();
    rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await service.onModuleInit();
    const made = deferred<void>();
    rs.spyOn(workspace, 'ensureDirectory').mockReturnValueOnce(made.promise);

    folders.loseEntries('/workspaces');
    await rs.advanceTimersByTimeAsync(WATCH_RETRY_FIRST_MS);
    service.onModuleDestroy();
    made.resolve();
    await rs.advanceTimersByTimeAsync(0);

    expect(workspace.ensureDirectory).toHaveBeenCalledTimes(1);
    expect(folders.entryWatchers).toHaveLength(1);
  });

  it('should try a directory that cannot be watched again, waiting twice as long each time up to a limit, warning once per run of failures, and list it once watched', async () => {
    useFakeClock();
    const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const tries = rs.spyOn(folders, 'watchEntries');
    folders.unwatchable.add('/workspaces');
    await service.onModuleInit();
    expect(heard).toEqual([]);

    let delay = WATCH_RETRY_FIRST_MS;
    for (let attempt = 2; attempt <= 9; attempt++) {
      await rs.advanceTimersByTimeAsync(delay - 1);
      expect(tries).toHaveBeenCalledTimes(attempt - 1);
      await rs.advanceTimersByTimeAsync(1);
      expect(tries).toHaveBeenCalledTimes(attempt);
      delay = Math.min(delay * 2, WATCH_RETRY_MAX_MS);
    }
    expect(delay).toBe(WATCH_RETRY_MAX_MS);
    expect(warn.mock.calls).toEqual([[FAILED]]);

    folders.unwatchable.delete('/workspaces');
    await rs.advanceTimersByTimeAsync(WATCH_RETRY_MAX_MS);
    expect(folders.entryWatchers).toHaveLength(1);
    expect(heard).toEqual([['shop']]);
  });

  it('should back off, warning once, when each new watch is lost as soon as it is armed', async () => {
    useFakeClock();
    const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await service.onModuleInit();

    let delay = WATCH_RETRY_FIRST_MS;
    for (let watches = 1; watches <= 8; watches++) {
      workspace.folders = [`project-${watches}`];
      folders.loseEntries('/workspaces');
      await rs.advanceTimersByTimeAsync(delay - 1);
      expect(folders.entryWatchers).toHaveLength(watches);
      await rs.advanceTimersByTimeAsync(1);
      expect(folders.entryWatchers).toHaveLength(watches + 1);
      expect(heard.at(-1)).toEqual([`project-${watches}`]);
      delay = Math.min(delay * 2, WATCH_RETRY_MAX_MS);
    }

    expect(delay).toBe(WATCH_RETRY_MAX_MS);
    expect(warn.mock.calls).toEqual([[FAILED]]);
  });

  it('should start over from the first delay, warning again, when the lost watch had lived long', async () => {
    useFakeClock();
    const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await service.onModuleInit();
    folders.loseEntries('/workspaces');
    await rs.advanceTimersByTimeAsync(WATCH_RETRY_FIRST_MS);

    await rs.advanceTimersByTimeAsync(WATCH_RETRY_MAX_MS);
    folders.loseEntries('/workspaces');
    await rs.advanceTimersByTimeAsync(WATCH_RETRY_FIRST_MS);

    expect(folders.entryWatchers).toHaveLength(3);
    expect(warn.mock.calls).toEqual([[FAILED], [FAILED]]);
  });

  it('should watch no more when destroyed while waiting to watch a lost directory again', async () => {
    useFakeClock();
    rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await service.onModuleInit();
    folders.loseEntries('/workspaces');

    service.onModuleDestroy();
    await rs.advanceTimersByTimeAsync(WATCH_RETRY_MAX_MS);

    expect(workspace.ensuredDirectories).toEqual(['/workspaces']);
    expect(folders.entryWatchers).toHaveLength(1);
  });

  it('should neither make nor watch the directory for a loss heard after it was destroyed', async () => {
    rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await service.onModuleInit();
    service.onModuleDestroy();

    folders.entryWatchers[0]!.handlers.onLost();
    await Promise.resolve();

    expect(workspace.ensuredDirectories).toEqual(['/workspaces']);
    expect(folders.entryWatchers).toHaveLength(1);
  });

  it('should try no more once destroyed', async () => {
    useFakeClock();
    rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    folders.unwatchable.add('/workspaces');
    await service.onModuleInit();
    folders.unwatchable.delete('/workspaces');

    service.onModuleDestroy();
    await rs.advanceTimersByTimeAsync(WATCH_RETRY_FIRST_MS);

    expect(workspace.ensuredDirectories).toEqual(['/workspaces']);
    expect(folders.entryWatchers).toHaveLength(0);
  });

  it('should log a listener that fails and keep telling the others', async () => {
    const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    service.onChange(() => {
      throw new Error('socket gone');
    });
    await service.onModuleInit();

    workspace.folders = ['shop', 'blog'];
    folders.triggerEntries('/workspaces');

    await rs.waitFor(() => expect(heard).toEqual([['shop'], ['shop', 'blog']]));
    expect(error).toHaveBeenCalledWith('project_folders_listener_failed: socket gone');
  });

  it('should stop telling a listener that unsubscribed, and stop watching on destroy', async () => {
    const late: (readonly string[])[] = [];
    const unsubscribe = service.onChange((projects) => {
      late.push(projects);
    });
    await service.onModuleInit();
    unsubscribe();

    workspace.folders = ['shop', 'blog'];
    folders.triggerEntries('/workspaces');
    await rs.waitFor(() => expect(heard).toEqual([['shop'], ['shop', 'blog']]));
    expect(late).toEqual([['shop']]);

    service.onModuleDestroy();
    expect(folders.entryWatchers[0]!.closed).toBe(true);
  });
});
