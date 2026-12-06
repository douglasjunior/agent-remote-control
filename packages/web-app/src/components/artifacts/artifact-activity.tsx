import type { ArtifactActor, ArtifactFieldChange, ArtifactHistoryEvent } from '@agent-remote-control/protocol/artifact';
import { Cpu, User } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useArtifactLabels } from '../../artifacts/artifact-labels.js';
import { localeOf } from '../../i18n/language.js';
import { serverText } from '../../i18n/server-message.js';
import { agentIdentity } from '../../lib/agent-identity.js';
import { formatRelativeTime } from '../../lib/format.js';
import { useNow } from '../../lib/use-now.js';
import { AgentMark } from '../agent/agent-mark.js';
import { Markdown } from '../entries/markdown.js';
import { Button } from '../ui/button.js';
import { Textarea } from '../ui/textarea.js';


const SECTION_PREFIX = 'section:';

function ActorAvatar({ actor }: { readonly actor: ArtifactActor }) {
  if (actor.kind === 'agent') {
    return <AgentMark role={actor.role} roleName={actor.roleName} size="sm" />;
  }
  const Icon = actor.kind === 'user' ? User : Cpu;
  return (
    <span className="grid size-[26px] shrink-0 place-items-center rounded-full border bg-muted text-muted-foreground">
      <Icon aria-hidden className="size-3.5" />
    </span>
  );
}

function Change({ change }: { readonly change: ArtifactFieldChange }) {
  const { t } = useTranslation('board');
  const { sections, statuses, refinementStates } = useArtifactLabels();
  const valueLabels: Readonly<Record<string, string>> = { ...statuses, ...refinementStates };
  const fieldLabels: Readonly<Record<string, string>> = {
    status: t('activity.fields.status'),
    title: t('activity.fields.title'),
    parent: t('activity.fields.parent'),
    depends_on: t('activity.fields.depends_on'),
    business_refinement: t('activity.fields.business_refinement'),
    design_refinement: t('activity.fields.design_refinement'),
    technical_refinement: t('activity.fields.technical_refinement'),
    branch: t('activity.fields.branch'),
    direct_commits: t('activity.fields.direct_commits'),
    direct_claim: t('activity.fields.direct_claim'),
    projects: t('activity.fields.projects'),
    project: t('activity.fields.project'),
  };
  /** `depends_on` reads as "Depends on", `section:test_cases` as "Test cases"; a field this list does not know keeps its own name. */
  const fieldLabel = (field: string): string => {
    if (field.startsWith(SECTION_PREFIX)) {
      const section = field.slice(SECTION_PREFIX.length);
      return sections[section as keyof typeof sections] ?? section;
    }
    return fieldLabels[field] ?? field;
  };
  const valueLabel = (value: string): string => valueLabels[value] ?? value;
  return (
    <li className="flex flex-wrap items-baseline gap-1 text-[12.5px] text-muted-foreground">
      <span className="font-medium text-foreground/80">{fieldLabel(change.field)}</span>
      {change.from !== undefined && change.from !== '' && <span className="line-through decoration-muted-foreground/50">{valueLabel(change.from)}</span>}
      {change.to !== undefined && change.to !== '' && (
        <>
          <span aria-hidden>→</span>
          <span className="text-foreground">{valueLabel(change.to)}</span>
        </>
      )}
    </li>
  );
}

function HistoryItem({ event, now }: { readonly event: ArtifactHistoryEvent; readonly now: number }) {
  const { t, i18n } = useTranslation('board');
  const actorName = (actor: ArtifactActor): string => {
    if (actor.kind === 'agent') {
      return agentIdentity(actor.role, actor.roleName).label;
    }
    return actor.kind === 'user' ? t('activity.you') : t('activity.system');
  };
  return (
    <li className="group/item relative flex gap-3 pb-5 last:pb-0">
      <span aria-hidden className="absolute top-8 bottom-1 left-[12.5px] w-px bg-border group-last/item:hidden" />
      <ActorAvatar actor={event.actor} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-sm">
          <span className="font-medium">{actorName(event.actor)}</span>
          {' '}
          <span className="text-muted-foreground">{serverText(event.summary, event)}</span>
          <time dateTime={event.at} title={new Date(event.at).toLocaleString(localeOf(i18n.language))} className="ml-2 text-xs text-muted-foreground/80">
            {formatRelativeTime(event.at, now)}
          </time>
        </p>
        {event.changes && event.changes.length > 0 && (
          <ul className="flex flex-col gap-0.5">
            {event.changes.map(change => <Change key={change.field} change={change} />)}
          </ul>
        )}
        {event.text && (
          <div className="rounded-xl rounded-tl-sm border bg-muted/40 px-3 py-2">
            <Markdown text={event.text} />
          </div>
        )}
      </div>
    </li>
  );
}

/** The comments and every change of an artifact, newest first, under a box to comment. */
export function ArtifactActivity({ history, onComment }: {
  readonly history: readonly ArtifactHistoryEvent[];
  readonly onComment: (text: string) => Promise<boolean>;
}) {
  const { t } = useTranslation('board');
  const now = useNow(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSending(true);
    if (await onComment(text.trim())) {
      setText('');
    }
    setSending(false);
  };

  return (
    <section aria-labelledby="artifact-activity" className="flex flex-col gap-4">
      <h3 id="artifact-activity" className="font-heading text-sm font-semibold">{t('activity.title')}</h3>
      <form onSubmit={event => void submit(event)} className="flex flex-col gap-2">
        <Textarea
          aria-label={t('activity.commentLabel')}
          placeholder={t('activity.commentPlaceholder')}
          value={text}
          onChange={event => setText(event.target.value)}
          className="max-h-48 min-h-16"
        />
        <Button type="submit" size="sm" className="self-end" disabled={sending || text.trim() === ''}>{t('activity.comment')}</Button>
      </form>
      <ol className="flex flex-col">
        {[...history].reverse().map(event => <HistoryItem key={event.id} event={event} now={now} />)}
      </ol>
    </section>
  );
}
