// Copies what the TypeScript build leaves out: the splash page and its preload, and the tray icon.
import { cpSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';


const root = resolve(import.meta.dirname, '..');

cpSync(resolve(root, 'src/windows/splash'), resolve(root, 'dist/windows/splash'), { recursive: true, filter: source => !source.endsWith('.ts') });
mkdirSync(resolve(root, 'dist/assets'), { recursive: true });
cpSync(resolve(root, '../web/public/icons/icon-192.png'), resolve(root, 'dist/assets/tray.png'));
