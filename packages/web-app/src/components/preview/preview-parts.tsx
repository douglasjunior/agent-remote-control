import type { MessageParams } from '@agent-remote-control/protocol/message-text';
import type { PreviewServicePhase, PreviewServiceState, PreviewTask } from '@agent-remote-control/protocol/preview';
import type { TFunction } from 'i18next';
import { Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { serverText } from '../../i18n/server-message.js';
import { useCopyText } from '../../lib/use-copy-text.js';
import { Button } from '../ui/button.js';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '../ui/select.js';

import { fixPreviewPrompt, type PreviewFailureStep, setUpPreviewPrompt } from './preview-prompts.js';
import { type PreviewView, serviceStateOf } from './preview-view.js';
import type { TargetChoice } from './use-target-choices.js';


const PHASE_TEXTS = { prepare: 'preparing', start: 'starting', build: 'building' } as const satisfies Record<PreviewServicePhase, string>;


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

/** The projects, then the task folders under "Changes in progress"; a long name is cut before the check mark and shown in full on hover. */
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
      items={choices.map(({ value, name }) => ({ value, label: name }))}
    >
      <SelectTrigger aria-label={t('targetSelect.label')} size="sm" title={choice?.label} className="max-w-56 min-w-0">
        <SelectValue placeholder={t('targetSelect.placeholder')} />
      </SelectTrigger>
      <SelectContent>
        {(['project', 'task'] as const).map((group) => {
          const members = choices.filter(candidate => candidate.group === group);
          return members.length === 0
            ? null
            : (
              <SelectGroup key={group}>
                <SelectLabel>{groupTitles[group]}</SelectLabel>
                {members.map(member => (
                  <SelectItem key={member.value} value={member.value} title={member.label}>
                    <span className="block max-w-[calc(var(--anchor-width)-3.5rem)] truncate">{member.name}</span>
                  </SelectItem>
                ))}
              </SelectGroup>
            );
        })}
      </SelectContent>
    </Select>
  );
}

/** A select of the previews (the web services) of the project, shown when it has more than one. */
export function ServiceSelect({ previews, service, onChange }: {
  readonly previews: readonly string[];
  readonly service: string | null;
  readonly onChange: (service: string) => void;
}) {
  const { t } = useTranslation('preview');
  if (previews.length < 2) {
    return null;
  }
  return (
    <Select value={service ?? ''} onValueChange={next => next !== null && onChange(next)} items={previews.map(name => ({ value: name, label: name }))}>
      <SelectTrigger aria-label={t('serviceSelect.label')} size="sm" className="max-w-40 min-w-0">
        <SelectValue placeholder={t('serviceSelect.placeholder')} />
      </SelectTrigger>
      <SelectContent>
        {previews.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

/** Where each service of the preview is, while some are not running yet. */
function ServiceList({ services }: { readonly services: readonly PreviewServiceState[] }) {
  const { t } = useTranslation('preview');
  const label = (service: PreviewServiceState): string => {
    switch (service.status) {
      case 'waiting':
        return t('services.waiting');
      case 'starting':
        return t(`services.${PHASE_TEXTS[service.phase]}`);
      case 'running':
        return t('services.running');
      case 'failed':
        return t('services.failed');
    }
  };
  if (services.length < 2) {
    return null;
  }
  return (
    <ul aria-label={t('services.label')} className="flex flex-col gap-1 text-xs text-muted-foreground">
      {services.map(service => (
        <li key={service.name} className="flex items-center gap-2">
          <span className="font-mono text-foreground">{service.name}</span>
          <span>{label(service)}</span>
        </li>
      ))}
    </ul>
  );
}

type Failure = {
  readonly step: PreviewFailureStep;
  /** The setup step or the service that failed. */
  readonly name: string;
  readonly error: string;
  readonly code?: string;
  readonly params?: MessageParams;
  readonly logs: readonly string[];
  readonly logsCut: boolean;
};

/**
 * Why a setup step or a service failed, in plain words, with its whole output to read or copy, and a button that hands
 * the composer a message asking the CEO to fix it.
 */
function FailureAlert({ failure, preview, project, task, onDraft }: {
  readonly failure: Failure;
  readonly preview: string | null;
  readonly project: string;
  readonly task?: PreviewTask;
  readonly onDraft: (draft: string) => void;
}) {
  const { t } = useTranslation('preview');
  const { step, name, error, logs, logsCut } = failure;
  const failed: Record<PreviewFailureStep, string> = {
    setup: t('failure.setupFailed', { name }),
    prepare: t('failure.prepareFailed', { name }),
    start: t('failure.serviceFailed', { name }),
    build: t('failure.buildFailed', { name }),
  };
  const log = logs.join('\n');
  const fix = () => onDraft(fixPreviewPrompt({ preview, project, taskId: task?.taskId, step, name, error, logs, logsCut }));

  return (
    <div role="alert" className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
      <div className="flex flex-col gap-1">
        <p className="font-medium text-destructive">{failed[step]}</p>
        <p className="text-xs text-muted-foreground">{serverText(error, failure)}</p>
      </div>
      {logs.length > 0 && (
        <details className="flex flex-col gap-2">
          <summary className="cursor-pointer text-xs text-muted-foreground">{t('failure.showLog')}</summary>
          {logsCut && <p className="mt-2 text-xs text-muted-foreground">{t('failure.logCut')}</p>}
          <pre aria-label={t('failure.logOf', { name })} className="mt-2 max-h-72 overflow-auto font-mono text-xs whitespace-pre-wrap text-muted-foreground">{log}</pre>
          <CopyLogButton log={log} />
        </details>
      )}
      <Button variant="outline" className="self-start" onClick={fix}>{t('failure.requestFix')}</Button>
    </div>
  );
}

function CopyLogButton({ log }: { readonly log: string }) {
  const { t } = useTranslation('preview');
  const { status, copy } = useCopyText(log);
  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" size="sm" onClick={copy}>{status === 'copied' ? t('actions.copied', { ns: 'common' }) : t('failure.copyLog')}</Button>
      {status === 'failed' && <span role="alert" className="text-xs text-destructive">{t('failure.copyFailed')}</span>}
    </div>
  );
}

export function Loading({ text }: { readonly text: string }) {
  return (
    <div role="status" className="m-auto flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" />
      {text}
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
 * runs. The server keeps a set-up preview open, so there is no start button: the only action on a preview is to try
 * again after a failure or a refusal. A failure shows the setup step, or the failed services among the ones the shown
 * service needs (the shown one first), above one retry, which starts them again.
 */
export function PreviewBody({ view, service, refusal, project, task, onRetry, onDraft, children }: {
  readonly view: PreviewView | null;
  readonly service: string | null;
  readonly refusal: string | null;
  readonly project: string;
  readonly task?: PreviewTask;
  readonly onRetry: () => void;
  readonly onDraft: (draft: string) => void;
  readonly children: ReactNode;
}) {
  const { t } = useTranslation('preview');
  const shown = serviceStateOf(view, service);
  const failures = failuresOf(view, service);
  const failureAlerts = (
    <>
      {failures.map(failure => <FailureAlert key={`${failure.step}:${failure.name}`} failure={failure} preview={service} project={project} task={task} onDraft={onDraft} />)}
      <Button className="self-start" onClick={onRetry}>{t('actions.retry', { ns: 'common' })}</Button>
    </>
  );
  if (shown?.status === 'running') {
    return failures.length === 0
      ? children
      : (
        <>
          <div className="flex max-h-[45%] shrink-0 flex-col gap-3 overflow-y-auto border-b p-4">
            <p className="text-sm text-muted-foreground">{t('body.runningWithout')}</p>
            {failureAlerts}
          </div>
          {children}
        </>
      );
  }
  let content: ReactNode = null;
  if (view === null) {
    content = refusal === null ? <Loading text={t('body.checking')} /> : null;
  } else if (!view.configured) {
    content = (
      <>
        <p className="text-sm text-muted-foreground">{t('body.notConfigured')}</p>
        <Button variant="outline" onClick={() => onDraft(setUpPreviewPrompt(project))}>{t('body.askSetUp')}</Button>
      </>
    );
  } else if (failures.length > 0) {
    content = failureAlerts;
  } else {
    content = (
      <>
        <Loading text={startingText(t, view, shown)} />
        {view.state.status !== 'stopped' && <ServiceList services={view.state.services} />}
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

function startingText(t: TFunction<'preview'>, view: PreviewView, shown: PreviewServiceState | undefined): string {
  if (view.state.status === 'starting') {
    return t('body.runningStep', { step: view.state.step });
  }
  if (shown?.status === 'waiting') {
    return t('body.waitingFor', { name: shown.name });
  }
  if (shown?.status === 'starting') {
    return t(`body.${PHASE_TEXTS[shown.phase]}`, { name: shown.name });
  }
  return t('body.startingPreview');
}

/** `service` and every service it depends on, directly or through another, among the ones the preview runs. */
function neededBy(services: readonly PreviewServiceState[], service: string | null): ReadonlySet<string> {
  const needed = new Set<string>();
  const pending = service === null ? [] : [service];
  while (pending.length > 0) {
    const name = pending.pop()!;
    const state = services.find(candidate => candidate.name === name);
    if (state !== undefined && !needed.has(name)) {
      needed.add(name);
      pending.push(...state.dependsOn);
    }
  }
  return needed;
}

/** The failed setup step, or the failed services `service` needs with `service` first. */
function failuresOf(view: PreviewView | null, service: string | null): readonly Failure[] {
  if (view === null || view.state.status === 'stopped') {
    return [];
  }
  if (view.state.status === 'failed') {
    const { step, error, code, params, logs, logsCut } = view.state;
    return [{ step: 'setup', name: step, error, ...(code !== undefined && { code }), ...(params !== undefined && { params }), logs, logsCut }];
  }
  const needed = neededBy(view.state.services, service);
  const failed = view.state.services.filter((candidate): candidate is Extract<PreviewServiceState, { status: 'failed' }> => candidate.status === 'failed' && needed.has(candidate.name));
  return [...failed]
    .sort((left, right) => Number(right.name === service) - Number(left.name === service))
    .map(({ phase, name, error, code, params, logs, logsCut }) => ({ step: phase, name, error, ...(code !== undefined && { code }), ...(params !== undefined && { params }), logs, logsCut }));
}
