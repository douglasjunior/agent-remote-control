import type { TeamMember } from '../../conversations/team-state.js';


export interface SquadStatus {
  /** Whether anyone works or waits for the user. */
  readonly live: boolean;
  readonly working: number;
  /** Whether an agent asks the user a question. */
  readonly waiting: boolean;
  /** How many agents have work a restart stopped. */
  readonly stopped: number;
  /** What the squad reports when nobody works, waits or stopped. */
  readonly idle: 'failed' | 'delivered' | 'ready';
}

export function squadStatus(members: readonly TeamMember[]): SquadStatus {
  const working = members.filter(member => member.state === 'working').length;
  const waiting = members.some(member => member.state === 'waiting');
  const stopped = members.filter(member => member.interruptedWorkId !== undefined).length;
  const delivered = members.some(member => member.role === 'CEO' && member.state === 'done');
  const idle = members.some(member => member.state === 'failed') ? 'failed' : delivered ? 'delivered' : 'ready';
  return { live: working > 0 || waiting, working, waiting, stopped, idle };
}

/** Whether an agent waits for the user or has work a restart stopped, which a collapsed panel must not hide. */
export function squadNeedsAttention(members: readonly TeamMember[]): boolean {
  return members.some(member => member.state === 'waiting' || member.interruptedWorkId !== undefined);
}
