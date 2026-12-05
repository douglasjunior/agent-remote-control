import type { IDesktopDialogs } from './bootstrap.js';
import type { ProjectsFolder } from './projects-folder.js';


export type FolderChoiceDependencies = {
  folders: Pick<ProjectsFolder, 'check'>;
  dialogs: Pick<IDesktopDialogs, 'pickDirectory' | 'confirmWarning' | 'showProblem'>;
};

/**
 * The folder dialog and the checks of the projects folder, as the first launch and the tray's "Change…" run them, for the
 * settings screen: a folder that cannot be used is explained and the dialog opens again; one with a warning is used only
 * when the person agrees.
 */
export class FolderChoice {
  constructor(private readonly deps: FolderChoiceDependencies) {}

  /** The folder the person chose, or `undefined` when they close the dialog. */
  async choose(startAt: string): Promise<string | undefined> {
    const { dialogs, folders } = this.deps;
    for (;;) {
      const candidate = await dialogs.pickDirectory(startAt);
      if (!candidate) {
        return undefined;
      }
      const check = await folders.check(candidate);
      if (check.problem) {
        await dialogs.showProblem(check.problem);
      } else if (!check.warning || await dialogs.confirmWarning(check.warning)) {
        return candidate;
      }
    }
  }
}
