export type ProcessRow = {
  readonly pid: number;
  readonly ppid: number;
  /** The process ended and waits for its parent to collect it. */
  readonly zombie: boolean;
  /** The start time `ps` prints, which tells a process from a later one that reuses its pid. */
  readonly started: string;
};

/** The columns `parseProcessTable` reads. */
export const PROCESS_TABLE_ARGS = ['-A', '-o', 'pid=,ppid=,stat=,lstart='] as const;

export function parseProcessTable(table: string): ProcessRow[] {
  const rows: ProcessRow[] = [];
  for (const line of table.split('\n')) {
    const [pid = '', ppid = '', stat = '', ...start] = line.trim().split(/\s+/);
    if (/^\d+$/.test(pid) && /^\d+$/.test(ppid) && stat !== '' && start.length > 0) {
      rows.push({ pid: Number(pid), ppid: Number(ppid), zombie: stat.startsWith('Z'), started: start.join(' ') });
    }
  }
  return rows;
}
