import type { PreviewMode } from '@agent-remote-control/protocol/preview';
import { ChevronRight, Circle, CircleCheck, CircleX, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { serverText } from '../../i18n/server-message.js';
import { cn } from '../../lib/utils.js';
import { Badge } from '../ui/badge.js';
import { Button } from '../ui/button.js';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../ui/collapsible.js';

import { PreviewLog } from './preview-log.js';
import { fixPreviewPrompt } from './preview-prompts.js';
import type { TimelineEntry, TimelineStatus } from './preview-timeline-model.js';
import type { PreviewTarget } from './preview-view.js';
import { usePreviewOutput } from './use-preview-output.js';


type TimelineProps = {
  readonly entries: readonly TimelineEntry[];
  /** The entry open from the start, until the person opens or closes it: the failure that matters most. */
  readonly openFirst?: string;
  /** The web service the panel shows, which a request for a fix names. */
  readonly preview: string | null;
  readonly target: PreviewTarget;
  readonly mode: PreviewMode;
  /** The panel is shown: only then does an open entry read its output. */
  readonly active: boolean;
  readonly onDraft: (draft: string) => void;
};

const STATUS_ICONS = {
  waiting: <Circle aria-hidden className="size-4 shrink-0 text-muted-foreground" />,
  running: <Loader2 aria-hidden className="size-4 shrink-0 text-primary motion-safe:animate-spin" />,
  done: <CircleCheck aria-hidden className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />,
  failed: <CircleX aria-hidden className="size-4 shrink-0 text-destructive" />,
} as const satisfies Record<TimelineStatus, unknown>;

/**
 * The setup steps and the phases of the services of a preview, in the order they run, each with where it is; opening
 * one shows its output, live. A failed entry also says why and offers to ask the CEO for a fix.
 */
export function PreviewTimeline({ entries, openFirst, ...rest }: TimelineProps) {
  const { t } = useTranslation('preview');
  const [toggled, setToggled] = useState<Readonly<Record<string, boolean>>>({});
  return (
    <ol aria-label={t('timeline.label')} className="flex flex-col gap-0.5">
      {entries.map(entry => (
        <TimelineRow
          key={entry.key}
          entry={entry}
          open={toggled[entry.key] ?? entry.key === openFirst}
          onOpenChange={open => setToggled(current => ({ ...current, [entry.key]: open }))}
          {...rest}
        />
      ))}
    </ol>
  );
}

function TimelineRow({ entry, open, onOpenChange, preview, target, mode, active, onDraft }: Omit<TimelineProps, 'entries' | 'openFirst'> & {
  readonly entry: TimelineEntry;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation('preview');
  const output = usePreviewOutput(target, mode, entry.source, active && open);
  const { name, phase, status, failure } = entry;
  const statusText = phase === 'start' && status === 'done' ? t('timeline.status.up') : t(`timeline.status.${status}`);


  return (
    <li className={cn(!entry.needed && 'opacity-60')}>
      <Collapsible open={open} onOpenChange={onOpenChange}>
        <CollapsibleTrigger className="group flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
          {STATUS_ICONS[status]}
          <span className="truncate font-mono">{name}</span>
          <Badge variant="outline" className="shrink-0">{t(`timeline.phase.${phase ?? 'setup'}`)}</Badge>
          {!entry.needed && <span className="sr-only text-xs text-muted-foreground sm:not-sr-only">{t('timeline.notNeeded')}</span>}
          <span className={cn('ml-auto shrink-0 text-xs', status === 'failed' ? 'text-destructive' : 'text-muted-foreground')}>{statusText}</span>
          <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[panel-open]:rotate-90" />
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-2 pt-1 pr-2 pb-3 pl-8">
          {failure !== undefined && <p className="text-xs text-destructive">{serverText(failure.error, failure)}</p>}
          <PreviewLog name={name} output={output} />
          {failure !== undefined && (
            <Button
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => onDraft(fixPreviewPrompt({
                preview,
                project: target.project,
                taskId: target.task?.taskId,
                step: phase ?? 'setup',
                name,
                error: failure.error,
                logs: output.lines,
                logsCut: output.cut,
              }))}
            >
              {t('failure.requestFix')}
            </Button>
          )}
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}
