import type { RoleProfile } from '@agent-remote-control/protocol/agent-profile';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import type { TeamMember } from '../../conversations/team-state.js';
import { agentIdentity } from '../../lib/agent-identity.js';
import { formatDuration } from '../../lib/format.js';
import { profileSummary } from '../../lib/role-profile.js';
import { cn } from '../../lib/utils.js';
import { AgentMark, type AgentMarkState } from '../agent/agent-mark.js';
import { Button } from '../ui/button.js';


const COORDINATOR = 'CEO';

function timeOf(member: TeamMember, state: AgentMarkState, now: number): string | undefined {
  if ((state === 'working' || state === 'waiting') && member.startedAt !== undefined) {
    return formatDuration(Math.max(0, now - member.startedAt));
  }
  return member.durationMs === undefined ? undefined : formatDuration(member.durationMs);
}

/**
 * One role of the squad: mark, name, stage, time, a summary clamped to two lines and one ticker line with the latest
 * action. Selecting it reveals the role's responsibility; nothing here grows with the length of the conversation.
 */
export function Station({ member, profile, index, now, delegating, selected, highlighted, onSelect, onContinue }: {
  readonly member: TeamMember;
  readonly profile?: RoleProfile;
  readonly index: number;
  readonly now: number;
  /** Whether other agents are at work, which keeps the CEO active although it is not itself working. */
  readonly delegating: boolean;
  readonly selected: boolean;
  readonly highlighted: boolean;
  readonly onSelect: (role: string) => void;
  readonly onContinue: (workId: string) => void;
}) {
  const { t } = useTranslation('squads');
  const { label, stage, color, responsibility, tagline } = agentIdentity(member.role, member.roleName);
  const { state, line, action } = present();
  const time = timeOf(member, state, now);
  const { interruptedWorkId } = member;

  function present(): { state: AgentMarkState; line: string; action?: string } {
    if (member.role !== COORDINATOR) {
      return { state: member.state, line: member.summary ?? tagline, action: member.doing ?? t('station.starting') };
    }
    switch (member.state) {
      case 'working': return { state: 'working', line: t('station.thinking'), action: member.doing ?? t('station.thinking') };
      case 'waiting': return { state: 'waiting', line: t('station.askingYou') };
      case 'done': return { state: 'done', line: t('station.answerDelivered') };
      case 'failed': return { state: 'failed', line: t('station.hitProblem') };
      case 'idle': return delegating
        ? { state: 'working', line: t('station.coordinating'), action: t('station.waitingOnSquad') }
        : { state: 'idle', line: tagline };
    }
  }

  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        data-state={state}
        data-role={member.role}
        onClick={() => onSelect(member.role)}
        style={{ '--c': color, '--i': index } as CSSProperties}
        className={cn(
          'grid w-full grid-cols-[60px_minmax(0,1fr)] rounded-[15px] py-3 pr-2.5 text-left outline-none transition-colors duration-300 hover:bg-foreground/5 focus-visible:ring-[3px] focus-visible:ring-ring/50',
          'data-[state=working]:bg-[color-mix(in_oklab,var(--c)_9%,transparent)] data-[state=waiting]:bg-[color-mix(in_oklab,var(--c)_9%,transparent)]',
          selected && 'bg-[color-mix(in_oklab,var(--c)_9%,transparent)]',
          highlighted && 'bg-[color-mix(in_oklab,var(--c)_14%,transparent)]',
        )}
      >
        <span data-lens={member.role} className="relative z-10 flex justify-center">
          <AgentMark role={member.role} roleName={member.roleName} state={state} dim={state === 'idle'} size="lg" />
        </span>
        <span className="block min-w-0 pl-3">
          <span className="flex items-baseline gap-2">
            <span className={cn('font-heading text-[15.5px] leading-[1.3] font-semibold', state === 'idle' && !selected && 'text-muted-foreground')}>{label}</span>
            <span className="text-[11.5px] tracking-[.05em] text-muted-foreground/80 uppercase">{stage}</span>
            {time && <span className="ml-auto font-mono text-[12.5px] whitespace-nowrap text-muted-foreground tabular-nums">{time}</span>}
          </span>
          {profile && (
            <span data-profile className="mb-0.5 flex min-w-0 items-center gap-1.5 font-mono text-[11.5px] leading-[1.4] text-muted-foreground/80">
              <span className="truncate">{profileSummary(profile)}</span>
              {profile.agent && !profile.agent.available && <span className="shrink-0 font-sans font-medium text-destructive">{t('station.notInstalled')}</span>}
            </span>
          )}
          <span className={cn('line-clamp-2 block text-sm leading-[1.4] text-muted-foreground', (state === 'working' || state === 'waiting') && 'font-medium text-foreground')}>{line}</span>
          {state === 'working' && action && (
            <span className="mt-[7px] flex min-h-[18px] items-center gap-2 font-mono text-[12.5px] leading-[1.4] text-(--c)">
              <span aria-hidden className="inline-flex h-[11px] items-end gap-0.5">
                {[0, 1, 2].map(bar => <i key={bar} className="squad-ticker-bar h-full w-0.5 origin-bottom bg-(--c)" />)}
              </span>
              <span key={action} className="squad-ticker-text min-w-0 truncate">{action}</span>
            </span>
          )}
          {state === 'waiting' && <span className="mt-[7px] block text-[13px] font-semibold text-attention">{t('station.waitingForAnswer')}</span>}
          {state === 'failed' && <span className="mt-[7px] block text-[13px] font-semibold text-destructive">{t('station.failed')}</span>}
          {selected && (
            <span className="mt-[9px] block text-[13.5px] text-muted-foreground motion-safe:animate-in motion-safe:fade-in">
              <span className="mb-px block text-[11.5px] font-medium tracking-[.05em] text-muted-foreground/80 uppercase">{t('station.responsibility')}</span>
              {responsibility}
            </span>
          )}
        </span>
      </button>
      {interruptedWorkId !== undefined && (
        <div className="flex items-center justify-between gap-2 pr-2.5 pb-2 pl-[72px]">
          <span className="text-[13px] font-semibold text-attention">{t('station.interrupted')}</span>
          <Button size="sm" variant="outline" aria-label={t('station.continueLabel', { name: label })} onClick={() => onContinue(interruptedWorkId)}>{t('station.continue')}</Button>
        </div>
      )}
    </li>
  );
}
