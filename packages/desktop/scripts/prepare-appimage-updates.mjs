// The `artifactBuildCompleted` hook of electron-builder.yml: embeds the update information into the AppImage and writes
// its .zsync next to it (scripts/lib/appimage-updates.mjs). Building the AppImage needs zsyncmake (the zsync package).
import { spawn } from 'node:child_process';

import { prepareAppImageUpdates } from './lib/appimage-updates.mjs';
import { appendBlockmap, removeEmbeddedBlockmap } from './lib/electron-builder-blockmap.mjs';
import { readRange, writeRange } from './lib/file-range.mjs';


export default function artifactBuildCompleted(event) {
  return prepareAppImageUpdates(event, {
    read: readRange,
    write: writeRange,
    removeEmbeddedBlockmap,
    appendBlockmap,
    run: (command, args, options) => new Promise((done, fail) => {
      const child = spawn(command, args, { ...options, stdio: 'inherit' });
      child.once('error', fail);
      child.once('exit', (code, signal) => code === 0 ? done() : fail(new Error(`${command} ${args.join(' ')} exited with ${signal ?? code}.`)));
    }),
    log: message => console.log(message),
  });
}
