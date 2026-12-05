import { dirname, join } from 'node:path';


/** A path of an npm `.cmd` shim, relative to its folder: `"%dp0%\node_modules\…\cli.js"` or `"%~dp0\…"`. */
const SHIM_TARGET = /"%~?dp0%?\\([^"]+)"/gi;

/**
 * The script or `.exe` an npm `.cmd` shim runs, for a caller that runs the path it gets directly (the Claude Agent
 * SDK); any other path, or a shim it cannot read, comes back as given.
 */
export function resolveCmdShim(path: string, read: (file: string) => string): string {
  if (!/\.cmd$/i.test(path)) {
    return path;
  }
  let text: string;
  try {
    text = read(path);
  } catch {
    return path;
  }
  const targets = [...text.matchAll(SHIM_TARGET)].map(match => match[1]!).filter(target => !/^node\.exe$/i.test(target));
  const target = targets.at(-1);
  return target ? join(dirname(path), ...target.split('\\')) : path;
}
