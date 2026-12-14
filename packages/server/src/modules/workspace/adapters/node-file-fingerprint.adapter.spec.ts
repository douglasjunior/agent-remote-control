import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { NodeFileFingerprintAdapter } from './node-file-fingerprint.adapter.js';


describe('NodeFileFingerprintAdapter', () => {
  it('should hash the contents of existing files in any order and change when one of them changes', async () => {
    const adapter = new NodeFileFingerprintAdapter();
    const dir = mkdtempSync(join(tmpdir(), 'file-fingerprint-'));
    try {
      writeFileSync(join(dir, 'package.json'), '{"name":"shop"}');
      const first = await adapter.fingerprint(dir, ['package.json', 'pnpm-lock.yaml']);
      expect(await adapter.fingerprint(dir, ['pnpm-lock.yaml', 'package.json'])).toBe(first);

      writeFileSync(join(dir, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0');
      expect(await adapter.fingerprint(dir, ['package.json', 'pnpm-lock.yaml'])).not.toBe(first);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
