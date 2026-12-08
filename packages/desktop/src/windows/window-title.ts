import { sep } from 'node:path';


/**
 * The title of the main window: the title of the page and the projects folder the server runs with, written from the home
 * folder as `~` except on Windows, where the full path stays.
 */
export function windowTitle(pageTitle: string, folder: string | undefined, home: string, platform: string): string {
  if (!folder) {
    return pageTitle;
  }
  const shown = platform !== 'win32' && (folder === home || folder.startsWith(home + sep)) ? `~${folder.slice(home.length)}` : folder;
  return `${pageTitle} — ${shown}`;
}
