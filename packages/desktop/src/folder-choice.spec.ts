import { FolderChoice } from './folder-choice.js';


function create(picks: (string | undefined)[], checks: Record<string, { problem?: string; warning?: string }>, confirmations: boolean[] = []) {
  const problems: string[] = [];
  const startedAt: string[] = [];
  const choice = new FolderChoice({
    folders: { check: async path => checks[path] ?? {} },
    dialogs: {
      pickDirectory: async (startAt) => {
        startedAt.push(startAt);
        return picks.shift();
      },
      confirmWarning: async () => confirmations.shift() ?? false,
      showProblem: async (problem) => {
        problems.push(problem);
      },
    },
  });
  return { choice, problems, startedAt };
}

describe('FolderChoice', () => {
  it('should return the folder picked, with the dialog starting at the current one', async () => {
    const { choice, startedAt } = create(['/home/ana/Work'], {});

    await expect(choice.choose('/home/ana/Old')).resolves.toBe('/home/ana/Work');
    expect(startedAt).toEqual(['/home/ana/Old']);
  });

  it('should return nothing when the dialog is closed', async () => {
    const { choice } = create([undefined], {});

    await expect(choice.choose('/p')).resolves.toBeUndefined();
  });

  it('should explain a folder that cannot be used and open the dialog again', async () => {
    const { choice, problems } = create(['/Applications', '/home/ana/Work'], { '/Applications': { problem: 'System folder.' } });

    await expect(choice.choose('/p')).resolves.toBe('/home/ana/Work');
    expect(problems).toEqual(['System folder.']);
  });

  it('should use a folder with a warning only when the person agrees', async () => {
    const warned = { '/d/p': { warning: 'Synced.' }, '/d/q': { warning: 'Synced.' } };
    const { choice } = create(['/d/p', '/d/q'], warned, [false, true]);

    await expect(choice.choose('/p')).resolves.toBe('/d/q');
  });
});
