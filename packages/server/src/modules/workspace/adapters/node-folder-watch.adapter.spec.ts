import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import * as actualFs from 'node:fs' with { rstest: 'importActual' };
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
let currentListener: WatchListener | undefined;
let watchError: Error | null = null;

rs.mock('node:fs', () => ({
  ...actualFs,
  watch: rs.fn((_path: string, _options: unknown, listener: WatchListener) => {
    if (watchError) {
      throw watchError;
    }
    currentListener = listener;
    return currentWatcher;
  }),
}));

describe('NodeFolderWatchAdapter', () => {
  let adapter: NodeFolderWatchAdapter;

  beforeEach(() => {
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    adapter = new NodeFolderWatchAdapter();
    currentWatcher = new FakeWatcher();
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

      stop();
      expect(currentWatcher.closed).toBe(true);
    });

    it('should treat a missing filename as all watched files', async () => {
      const changes: (readonly string[])[] = [];
      const stop = adapter.watch('/workspaces/shop', ['package.json', 'pnpm-lock.yaml'], files => changes.push(files), 100);

      currentListener?.('change', null);
      await rs.advanceTimersByTimeAsync(100);

      expect(changes).toEqual([['package.json', 'pnpm-lock.yaml']]);
      stop();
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

      stop();
    });

    it('should return a no-op unsubscribe when watch throws synchronously', () => {
      watchError = new Error('ENOENT');

      const stop = adapter.watch('/missing', ['package.json'], () => undefined);

      expect(stop()).toBeUndefined();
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
