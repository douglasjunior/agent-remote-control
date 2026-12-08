// Signs the downloaded Electron.app ad hoc on macOS. The system refuses notifications from a bundle whose Info.plist is
// not sealed, which the unsigned development binary is. Other systems and installs without the binary skip it.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';


if (process.platform === 'darwin') {
  try {
    const executable = createRequire(import.meta.url)('electron');
    const bundle = resolve(dirname(executable), '..', '..');
    if (bundle.endsWith('.app') && existsSync(bundle)) {
      execFileSync('codesign', ['--force', '--deep', '--sign', '-', bundle], { stdio: 'inherit' });
    }
  } catch (error) {
    console.warn(`Electron was not signed for development: ${error instanceof Error ? error.message : error}`);
  }
}
