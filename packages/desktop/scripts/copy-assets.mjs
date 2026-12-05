// Copies what the TypeScript build leaves out: the splash page, the preload scripts of both windows, and the tray icons.
import { cpSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';


const root = resolve(import.meta.dirname, '..');

cpSync(resolve(root, 'src/windows/splash'), resolve(root, 'dist/windows/splash'), { recursive: true, filter: source => !source.endsWith('.ts') });
cpSync(resolve(root, 'src/windows/main'), resolve(root, 'dist/windows/main'), { recursive: true, filter: source => !source.endsWith('.ts') });
mkdirSync(resolve(root, 'dist/assets'), { recursive: true });
for (const icon of ['tray.png', 'trayTemplate.png', 'trayTemplate@2x.png']) {
  cpSync(resolve(root, 'build', icon), resolve(root, 'dist/assets', icon));
}
