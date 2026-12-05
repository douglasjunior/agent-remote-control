import { chmodSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { dataDirectoryAt, serverEnvironmentOf } from '../../paths/testing/fixed-directories.js';

import { NodeSettingChecksAdapter } from './node-setting-checks.adapter.js';


describe('NodeSettingChecksAdapter', () => {
  let directory: string;
  let adapter: NodeSettingChecksAdapter;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'setting-checks-'));
    adapter = new NodeSettingChecksAdapter(dataDirectoryAt(join(directory, 'data')), serverEnvironmentOf(3000, undefined, true, '127.0.0.1'));
  });

  afterEach(() => {
    rs.unstubAllEnvs();
    chmodSync(directory, 0o700);
    rmSync(directory, { recursive: true, force: true });
  });

  describe('projectsFolderProblem', () => {
    it('should take a missing folder with a space and an accent in its name, without creating it', async () => {
      const folder = join(directory, 'Projetos São Paulo', 'ARC');

      await expect(adapter.projectsFolderProblem(folder)).resolves.toBeNull();
      await expect(adapter.projectsFolderProblem(directory)).resolves.toBeNull();
      expect(existsSync(folder)).toBe(false);
    });

    it.each(['/', '/usr/local/arc', '/Users', '/home', '/var/lib/arc', '/opt'])('should refuse the system folder %s', async (folder) => {
      await expect(adapter.projectsFolderProblem(folder)).resolves.toContain('folder of the system');
    });

    it('should refuse a relative path', async () => {
      await expect(adapter.projectsFolderProblem('projects')).resolves.toBe('Use the full path of a folder');
    });

    it('should refuse the folders of ARC itself', async () => {
      rs.stubEnv('ARC_TOOLCHAIN_DIR', join(directory, 'resources', 'toolchain'));

      await expect(adapter.projectsFolderProblem(join(directory, 'data', 'projects'))).resolves.toContain('belongs to ARC');
      await expect(adapter.projectsFolderProblem(join(directory, 'resources', 'projects'))).resolves.toContain('belongs to ARC');
    });

    it('should refuse a folder it cannot create', async () => {
      rs.stubEnv('ARC_TOOLCHAIN_DIR', '');
      const file = join(directory, 'file');
      await import('node:fs/promises').then(fs => fs.writeFile(file, ''));

      await expect(adapter.projectsFolderProblem(join(file, 'projects'))).resolves.toContain('cannot create or write');
    });

    it.skipIf(process.getuid?.() === 0)('should refuse a folder under one it cannot write to', async () => {
      const locked = join(directory, 'locked');
      await import('node:fs/promises').then(fs => fs.mkdir(locked, { mode: 0o500 }));

      await expect(adapter.projectsFolderProblem(join(locked, 'projects'))).resolves.toContain('cannot create or write');
      chmodSync(locked, 0o700);
    });
  });

  describe('isPortFree', () => {
    let held: Server | undefined;

    afterEach(async () => {
      await new Promise(resolve => held?.close(resolve) ?? resolve(undefined));
      held = undefined;
    });

    it('should tell a free port from one another program holds', async () => {
      held = createServer();
      await new Promise<void>(resolve => held!.listen(0, '127.0.0.1', resolve));
      const port = (held.address() as { port: number }).port;

      await expect(adapter.isPortFree(port)).resolves.toBe(false);
      await new Promise(resolve => held!.close(resolve));
      held = undefined;
      await expect(adapter.isPortFree(port)).resolves.toBe(true);
    });
  });
});
