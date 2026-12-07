import { parseProcessTable } from './process-table.util.js';


describe('parseProcessTable', () => {
  it('should read the pid, the parent, the zombie state and the start time of each row', () => {
    const table = [' 4321  100 Ss   Tue Dec  1 11:32:33 2026', ' 4322 4321 Z+   Tue Dec  1 11:32:34 2026'].join('\n');

    expect(parseProcessTable(table)).toEqual([
      { pid: 4321, ppid: 100, zombie: false, started: 'Tue Dec 1 11:32:33 2026' },
      { pid: 4322, ppid: 4321, zombie: true, started: 'Tue Dec 1 11:32:34 2026' },
    ]);
  });

  it('should skip the lines that are not rows of the table', () => {
    expect(parseProcessTable(['', 'garbage', ' 1 x Ss Tue Dec 1 11:32:33 2026', ' 5 6 Ss'].join('\n'))).toEqual([]);
  });
});
