import { readdir } from 'node:fs/promises';
import { join } from 'node:path';


const MAX_DEPTH = 4;

/**
 * The git repositories inside a project folder, as paths relative to it (`.` for the folder itself), outermost first
 * and alphabetical within one depth. A repository's own folder is searched too, for the clones it holds. Dot folders
 * and `node_modules` are skipped, and so is a `.git` file, which marks a worktree or a submodule rather than a clone.
 */
export async function discoverRepositories(projectPath: string): Promise<readonly string[]> {
  const found: string[] = [];
  const pending: { readonly relative: string; readonly depth: number }[] = [{ relative: '.', depth: 0 }];
  while (pending.length > 0) {
    const { relative, depth } = pending.shift()!;
    const entries = await readdir(join(projectPath, relative), { withFileTypes: true }).catch(() => []);
    if (entries.some(entry => entry.name === '.git' && entry.isDirectory())) {
      found.push(relative);
    }
    if (depth < MAX_DEPTH) {
      const folders = entries
        .filter(entry => entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules')
        .map(entry => entry.name)
        .sort();
      pending.push(...folders.map(name => ({ relative: relative === '.' ? name : `${relative}/${name}`, depth: depth + 1 })));
    }
  }
  return found;
}
