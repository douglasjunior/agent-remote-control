import type { OfferedPreview, PreviewMode, PreviewServicePhase, PreviewServiceState, PreviewTask } from '@agent-remote-control/protocol/preview';
import { cn } from 'cn';
import type { TFunction } from 'i18next';
import { Loader2, Zap } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../ui/button.js';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '../ui/select.js';

import { setUpPreviewPrompt } from './preview-prompts.js';
import { failedEntries, type TimelineEntry, timelineOf } from './preview-timeline-model.js';
import { PreviewTimeline } from './preview-timeline.js';
import { type PreviewView, serviceStateOf } from './preview-view.js';
import type { TargetChoice } from './use-target-choices.js';


const PHASE_TEXTS = { cleanup: 'cleaningUp', prepare: 'preparing', start: 'starting', build: 'building' } as const satisfies Record<PreviewServicePhase, string>;

/** The lists of the bar's selects are as wide as their names need, however narrow the triggers are, within the window. */
const LIST_WIDTH = 'w-auto min-w-(--anchor-width) max-w-(--available-width)';
/** What a name has of a list as wide as the window, beside the paddings and the check mark. */
const ITEM_WIDTH = 'max-w-[calc(var(--available-width)-3rem)]';


export function Shell({ id, children }: { readonly id: string; readonly children: ReactNode }) {
  const { t } = useTranslation('preview');
  return (
    <aside id={id} aria-label={t('panel.title')} className="flex min-w-0 flex-1 flex-col">
      {children}
    </aside>
  );
}

export function Notice({ children }: { readonly children: ReactNode }) {
  return <p className="m-auto max-w-xs px-6 text-center text-sm text-muted-foreground">{children}</p>;
}

/** The panel with a title and one notice, for a preview that cannot be shown. */
export function NoticePanel({ id, children }: { readonly id: string; readonly children: string }) {
  const { t } = useTranslation('preview');
  return (
    <Shell id={id}>
      <div className="flex min-h-[52px] items-center border-b px-3 py-2">
        <h2 className="font-heading text-sm font-semibold">{t('panel.title')}</h2>
      </div>
      <Notice>{children}</Notice>
    </Shell>
  );
}

/** The projects, then the task folders under "Changes in progress"; a name longer than the window is cut and shown in full on hover. */
export function TargetSelect({ choices, choice, onChange }: {
  readonly choices: readonly TargetChoice[];
  readonly choice: TargetChoice | null;
  readonly onChange: (value: string) => void;
}) {
  const { t } = useTranslation('preview');
  const groupTitles = { project: t('targetSelect.yourApp'), task: t('targetSelect.changesInProgress') } as const;
  if (choices.length === 0) {
    return null;
  }
  return (
    <Select
      value={choice?.value ?? ''}
      onValueChange={next => next !== null && onChange(next)}
      items={choices.map(({ value, name }) => ({ value, label: <span className="truncate">{name}</span> }))}
    >
      <SelectTrigger aria-label={t('targetSelect.label')} size="sm" title={choice?.label} className="min-w-0 flex-1 @2xl:max-w-56 pointer-coarse:data-[size=sm]:h-9">
        <SelectValue placeholder={t('targetSelect.placeholder')} />
      </SelectTrigger>
      <SelectContent align="start" alignItemWithTrigger={false} className={LIST_WIDTH}>
        {(['project', 'task'] as const).map((group) => {
          const members = choices.filter(candidate => candidate.group === group);
          return members.length === 0
            ? null
            : (
              <SelectGroup key={group}>
                <SelectLabel>{groupTitles[group]}</SelectLabel>
                {members.map(member => (
                  <SelectItem key={member.value} value={member.value} title={member.label}>
                    <span className={cn('block truncate', ITEM_WIDTH)}>{member.name}</span>
                  </SelectItem>
                ))}
              </SelectGroup>
            );
        })}
      </SelectContent>
    </Select>
  );
}

/**
 * A select of the previews (the web services) of the project, shown when it has more than one. `marksLive` marks the
 * ones without a build, for a panel that shows builds and opens those with live reload.
 */
export function ServiceSelect({ previews, service, marksLive, onChange }: {
  readonly previews: readonly OfferedPreview[];
  readonly service: string | null;
  readonly marksLive: boolean;
  readonly onChange: (service: string) => void;
}) {
  const { t } = useTranslation('preview');
  if (previews.length < 2) {
    return null;
  }
  return (
    <Select value={service ?? ''} onValueChange={next => next !== null && onChange(next)} items={previews.map(({ name }) => ({ value: name, label: <span className="truncate">{name}</span> }))}>
      <SelectTrigger aria-label={t('serviceSelect.label')} size="sm" title={service ?? undefined} className="min-w-0 flex-1 @2xl:max-w-40 pointer-coarse:data-[size=sm]:h-9">
        <SelectValue placeholder={t('serviceSelect.placeholder')} />
      </SelectTrigger>
      <SelectContent align="start" alignItemWithTrigger={false} className={LIST_WIDTH}>
        {previews.map(({ name, bundled }) => (
          <SelectItem key={name} value={name}>
            <span className={cn('flex flex-col', ITEM_WIDTH)}>
              <span className="truncate">{name}</span>
              {marksLive && !bundled && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Zap aria-hidden className="size-3" />
                  {t('tunnel.liveReload')}
                </span>
              )}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** What the panel waits for, with a `note` about what it is opening. */
export function Loading({ text, note }: { readonly text: string; readonly note?: string }) {
  return (
    <div className="m-auto flex max-w-xs flex-col items-center gap-2 px-6 text-center text-sm text-muted-foreground">
      <p role="status" className="flex items-center gap-2">
        <Loader2 aria-hidden className="size-4 shrink-0 motion-safe:animate-spin" />
        {text}
      </p>
      {note !== undefined && <p className="text-xs">{note}</p>}
    </div>
  );
}

/** Why the server would not answer about a preview, with a way to ask again when nothing else on the panel does. */
export function RefusalAlert({ reason, onRetry }: { readonly reason: string; readonly onRetry?: () => void }) {
  const { t } = useTranslation('preview');
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
      <p className="font-medium text-destructive">{t('refusal.title')}</p>
      <p className="text-xs text-muted-foreground">{reason}</p>
      {onRetry !== undefined && <Button className="self-start" onClick={onRetry}>{t('actions.retry', { ns: 'common' })}</Button>}
    </div>
  );
}

/**
 * What the panel shows for a preview that is not running: checking, not set up, starting, or failed. The running
 * `service` is the `children`, which each panel draws its own way, under the services it needs that failed while it
 * runs, the setup step that runs again or a note that its dependencies changed. The server keeps a set-up preview
 * open, so there is no start button: the only action on a preview is to try again after a failure or a refusal, or
 * once its dependencies changed. While it starts or after it failed, a line says where it is above the timeline
 * of its setup steps and the phases of its services, the first failure the shown service suffers open. `note` says
 * something about the preview while it starts.
 */
export function PreviewBody({ view, service, refusal, project, task, mode, note: startNote, active, onRetry, onDraft, children }: {
  readonly view: PreviewView | null;
  readonly service: string | null;
  readonly refusal: string | null;
  readonly project: string;
  readonly task?: PreviewTask;
  readonly mode: PreviewMode;
  readonly note?: string;
  readonly active: boolean;
  readonly onRetry: () => void;
  readonly onDraft: (draft: string) => void;
  readonly children: ReactNode;
}) {
  const { t } = useTranslation('preview');
  const shown = serviceStateOf(view, service);
  const entries = timelineOf(view, service);
  const failed = failedEntries(entries, service);
  const timeline = (shownEntries: readonly TimelineEntry[]) => (
    <PreviewTimeline
      entries={shownEntries}
      openFirst={failed[0]?.key}
      preview={service}
      target={task === undefined ? { project } : { project, task }}
      mode={mode}
      active={active}
      onDraft={onDraft}
    />
  );
  const retryButton = <Button className="self-start" onClick={onRetry}>{t('actions.retry', { ns: 'common' })}</Button>;
  if (shown?.status === 'running') {
    const active = view?.state.status === 'active' ? view.state : undefined;
    const runningStep = active?.setup.find(step => step.status === 'running');
    let note: ReactNode = null;
    if (failed.length > 0) {
      note = (
        <div className="flex max-h-[45%] shrink-0 flex-col gap-3 overflow-y-auto border-b p-4">
          <p role="alert" className="text-sm text-muted-foreground">
            {failed[0].phase === undefined ? failureText(t, failed[0]) : t('body.runningWithout')}
          </p>
          {timeline(failed)}
          {retryButton}
        </div>
      );
    } else if (runningStep !== undefined) {
      note = (
        <p role="status" className="flex shrink-0 items-center gap-2 border-b p-4 text-sm text-muted-foreground">
          <Loader2 aria-hidden className="size-4 shrink-0 motion-safe:animate-spin" />
          {t('body.runningStep', { step: runningStep.name })}
        </p>
      );
    } else if (active?.dependenciesChanged) {
      note = (
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-b p-4">
          <p role="status" className="text-sm text-muted-foreground">{t('body.dependenciesChanged')}</p>
          <Button size="sm" variant="outline" onClick={onRetry}>{t('body.updateDependencies')}</Button>
        </div>
      );
    }
    return (
      <>
        {note}
        {children}
      </>
    );
  }

  let content: ReactNode = null;
  if (view === null) {
    content = refusal === null ? <Loading text={t('body.checking')} note={startNote} /> : null;
  } else if (!view.configured) {
    content = (
      <>
        <p className="text-sm text-muted-foreground">{t('body.notConfigured')}</p>
        <Button variant="outline" onClick={() => onDraft(setUpPreviewPrompt(project))}>{t('body.askSetUp')}</Button>
      </>
    );
  } else {
    content = (
      <>
        {failed.length > 0
          ? <p role="alert" className="text-sm font-medium text-destructive">{failureText(t, failed[0])}</p>
          : (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 aria-hidden className="size-4 shrink-0 motion-safe:animate-spin" />
              {startingText(t, view, shown)}
            </p>
          )}
        {failed.length === 0 && startNote !== undefined && <p className="text-xs text-muted-foreground">{startNote}</p>}
        {timeline(entries)}
        {failed.length > 0 && retryButton}
      </>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      {refusal !== null && <RefusalAlert reason={refusal} onRetry={view === null ? onRetry : undefined} />}
      {content}
    </div>
  );
}

/** What failed, in plain words: a setup step, or a service in one of its phases. */
function failureText(t: TFunction<'preview'>, entry: TimelineEntry): string {
  switch (entry.phase) {
    case undefined:
      return t('failure.setupFailed', { name: entry.name });
    case 'cleanup':
      return t('failure.cleanupFailed', { name: entry.name });
    case 'prepare':
      return t('failure.prepareFailed', { name: entry.name });
    case 'start':
      return t('failure.serviceFailed', { name: entry.name });
    case 'build':
      return t('failure.buildFailed', { name: entry.name });
  }
}

function startingText(t: TFunction<'preview'>, view: PreviewView, shown: PreviewServiceState | undefined): string {
  const step = view.state.status === 'active' ? view.state.setup.find(candidate => candidate.status === 'running') : undefined;
  if (step !== undefined) {
    return t('body.runningStep', { step: step.name });
  }
  if (shown?.status === 'waiting') {
    return t('body.waitingFor', { name: shown.name });
  }
  if (shown?.status === 'starting') {
    return t(`body.${PHASE_TEXTS[shown.phase]}`, { name: shown.name });
  }
  return t('body.startingPreview');
}
