import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import * as actualFs from 'node:fs' with { rstest: 'importActual' };
import * as actualFsPromises from 'node:fs/promises' with { rstest: 'importActual' };
import { stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { NodeFolderWatchAdapter } from './node-folder-watch.adapter.js';


class FakeWatcher extends EventEmitter {
  closed = false;

  close(): void {
    this.closed = true;
  }
}

type WatchListener = (eventType: string, filename: string | Buffer | null) => void;

let currentWatcher: FakeWatcher;
let watchers: FakeWatcher[] = [];
let currentListener: WatchListener | undefined;
let watchError: Error | null = null;

rs.mock('node:fs', () => ({
  ...actualFs,
  watch: rs.fn((_path: string, _options: unknown, listener: WatchListener) => {
    if (watchError) {
      throw watchError;
    }
    currentListener = listener;
    currentWatcher = new FakeWatcher();
    watchers.push(currentWatcher);
    return currentWatcher;
  }),
}));

rs.mock('node:fs/promises', () => ({
  ...actualFsPromises,
  stat: rs.fn(actualFsPromises.stat),
}));

describe('NodeFolderWatchAdapter', () => {
  let adapter: NodeFolderWatchAdapter;

  beforeEach(() => {
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    adapter = new NodeFolderWatchAdapter();
    currentWatcher = new FakeWatcher();
    watchers = [];
    currentListener = undefined;
    watchError = null;
  });

  afterEach(() => {
    rs.useRealTimers();
  });

  describe('watch', () => {
    it('should debounce matching file changes and ignore unrelated files', async () => {
      const changes: (readonly string[])[] = [];
      const stop = adapter.watch('/workspaces/shop', ['package.json', 'pnpm-lock.yaml'], files => changes.push(files), 200);

      currentListener?.('change', 'src/index.ts');
      await rs.advanceTimersByTimeAsync(200);
      expect(changes).toEqual([]);

      currentListener?.('change', 'package.json');
      currentListener?.('change', 'pnpm-lock.yaml');
      await rs.advanceTimersByTimeAsync(199);
      expect(changes).toEqual([]);

      await rs.advanceTimersByTimeAsync(1);
      expect(changes).toEqual([['package.json', 'pnpm-lock.yaml']]);

      stop!();
      expect(currentWatcher.closed).toBe(true);
    });

    it('should treat a missing filename as all watched files', async () => {
      const changes: (readonly string[])[] = [];
      const stop = adapter.watch('/workspaces/shop', ['package.json', 'pnpm-lock.yaml'], files => changes.push(files), 100);

      currentListener?.('change', null);
      await rs.advanceTimersByTimeAsync(100);

      expect(changes).toEqual([['package.json', 'pnpm-lock.yaml']]);
      stop!();
    });

    it('should stop watching and ignore further events when the watcher emits an error', async () => {
      const changes: (readonly string[])[] = [];
      const stop = adapter.watch('/workspaces/shop', ['package.json'], files => changes.push(files), 100);

      currentListener?.('change', 'package.json');
      currentWatcher.emit('error', new Error('EPERM'));
      expect(currentWatcher.closed).toBe(true);

      currentListener?.('change', 'package.json');
      await rs.advanceTimersByTimeAsync(200);
      expect(changes).toEqual([]);

      stop!();
    });

    it('should answer null for a folder it cannot watch', () => {
      watchError = new Error('ENOENT');

      expect(adapter.watch('/missing', ['package.json'], () => undefined)).toBeNull();
    });
  });

  describe('watchEntries', () => {
    let dir: string;
    let handlers: { onChange: ReturnType<typeof rs.fn>; onLost: ReturnType<typeof rs.fn> };
    let stop: (() => void) | null;

    function holdNextCheck() {
      let reject!: (error: Error) => void;
      rs.mocked(stat).mockImplementationOnce(() => new Promise((_resolve, fail) => {
        reject = fail;
      }));
      return { reject: (error: Error) => reject(error) };
    }

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'folder-entries-'));
      handlers = { onChange: rs.fn(), onLost: rs.fn() };
    });

    afterEach(() => {
      rmSync(dir, { recursive: true, force: true });
    });

    it('should call onChange once events of any entry stop arriving, named or not, and nothing after it stops', async () => {
      stop = adapter.watchEntries(dir, handlers, 100);

      currentListener?.('rename', 'shop');
      currentListener?.('rename', null);
      await rs.advanceTimersByTimeAsync(99);
      expect(handlers.onChange).not.toHaveBeenCalled();
      await rs.advanceTimersByTimeAsync(1);
      await rs.waitFor(() => expect(handlers.onChange).toHaveBeenCalledTimes(1));

      stop!();
      currentListener?.('rename', 'blog');
      await rs.advanceTimersByTimeAsync(100);
      expect(handlers.onChange).toHaveBeenCalledTimes(1);
      expect(handlers.onLost).not.toHaveBeenCalled();
      expect(currentWatcher.closed).toBe(true);
    });

    it('should follow a folder made again at the same path, renewing the watch after each burst', async () => {
      adapter.watchEntries(dir, handlers, 100);

      rmSync(dir, { recursive: true });
      mkdirSync(dir);
      currentListener?.('rename', null);
      await rs.advanceTimersByTimeAsync(100);
      await rs.waitFor(() => expect(handlers.onChange).toHaveBeenCalledTimes(1));

      expect(handlers.onLost).not.toHaveBeenCalled();
      expect(watchers.map(watcher => watcher.closed)).toEqual([true, false]);
      currentListener?.('rename', 'shop');
      await rs.advanceTimersByTimeAsync(100);
      await rs.waitFor(() => expect(handlers.onChange).toHaveBeenCalledTimes(2));
    });

    it.each([
      ['goes away', (folder: string) => rmSync(folder, { recursive: true })],
      [
        'is replaced by a file', (folder: string) => {
          rmSync(folder, { recursive: true });
          writeFileSync(folder, 'not a folder');
        },
      ],
    ])('should end the watch and call onLost when the path %s', async (_name, change) => {
      adapter.watchEntries(dir, handlers, 100);

      change(dir);
      currentListener?.('rename', null);
      await rs.advanceTimersByTimeAsync(100);

      await rs.waitFor(() => expect(handlers.onLost).toHaveBeenCalledTimes(1));
      expect(handlers.onChange).not.toHaveBeenCalled();
      expect(currentWatcher.closed).toBe(true);
    });

    it('should end the watch and call onLost when the watcher fails', () => {
      adapter.watchEntries(dir, handlers, 100);

      currentWatcher.emit('error', new Error('EPERM'));

      expect(handlers.onLost).toHaveBeenCalledTimes(1);
      expect(currentWatcher.closed).toBe(true);
    });

    it.each([
      ['the caller stops it', () => stop!(), 0],
      ['the watcher fails', () => currentWatcher.emit('error', new Error('EPERM')), 1],
    ])('should take no check that settles after %s as news', async (_name, endWatch, losses) => {
      const answer = holdNextCheck();
      stop = adapter.watchEntries(dir, handlers, 100);

      currentListener?.('rename', 'shop');
      await rs.advanceTimersByTimeAsync(100);
      endWatch();
      rmSync(dir, { recursive: true });
      answer.reject(new Error('ENOENT'));
      await rs.advanceTimersByTimeAsync(0);

      expect(handlers.onChange).not.toHaveBeenCalled();
      expect(handlers.onLost).toHaveBeenCalledTimes(losses);
      expect(currentWatcher.closed).toBe(true);
    });

    it.each([
      ['does not exist', (folder: string) => join(folder, 'missing')],
      [
        'is a file', (folder: string) => {
          writeFileSync(join(folder, 'file.txt'), 'text');
          return join(folder, 'file.txt');
        },
      ],
    ])('should not watch a folder that %s', (_name, pathOf) => {
      expect(adapter.watchEntries(pathOf(dir), handlers)).toBeNull();
      expect(handlers.onLost).not.toHaveBeenCalled();
    });

    it('should not watch a folder the platform refuses to watch', () => {
      watchError = new Error('ENOSPC');

      expect(adapter.watchEntries(dir, handlers)).toBeNull();
      expect(handlers.onLost).not.toHaveBeenCalled();
    });
  });

  describe('fingerprint', () => {
    it('should hash the contents of existing files and change when any watched file changes', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'folder-watch-'));
      try {
        writeFileSync(join(dir, 'package.json'), '{"name":"shop"}');
        const first = await adapter.fingerprint(dir, ['package.json', 'pnpm-lock.yaml']);
        const same = await adapter.fingerprint(dir, ['pnpm-lock.yaml', 'package.json']);
        expect(same).toBe(first);

        writeFileSync(join(dir, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0');
        const second = await adapter.fingerprint(dir, ['package.json', 'pnpm-lock.yaml']);
        expect(second).not.toBe(first);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });
});
