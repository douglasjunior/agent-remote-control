import type { PreviewMode, PreviewPhase, PreviewTask } from '@agent-remote-control/protocol/preview';
import { Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';

import { useCopyText } from '../../lib/use-copy-text.js';
import { Button } from '../ui/button.js';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '../ui/select.js';

import { fixPreviewPrompt, setUpPreviewPrompt } from './preview-prompts.js';
import type { PreviewView } from './use-preview.js';
import type { TargetChoice } from './use-target-choices.js';


export function Shell({ id, children }: { readonly id: string; readonly children: ReactNode }) {
  return (
    <aside id={id} aria-label="Preview" className="flex min-w-0 flex-1 flex-col">
      {children}
    </aside>
  );
}

export function Notice({ children }: { readonly children: ReactNode }) {
  return <p className="m-auto max-w-xs px-6 text-center text-sm text-muted-foreground">{children}</p>;
}

/** The panel with a title and one notice, for a preview that cannot be shown. */
export function NoticePanel({ id, children }: { readonly id: string; readonly children: string }) {
  return (
    <Shell id={id}>
      <div className="flex min-h-[52px] items-center border-b px-3 py-2">
        <h2 className="font-heading text-sm font-semibold">Preview</h2>
      </div>
      <Notice>{children}</Notice>
    </Shell>
  );
}

const GROUP_TITLES = { project: 'Your app', task: 'Changes in progress' } as const;

/** The projects, then the task folders under "Changes in progress"; a long name is cut before the check mark and shown in full on hover. */
export function TargetSelect({ choices, choice, onChange }: {
  readonly choices: readonly TargetChoice[];
  readonly choice: TargetChoice | null;
  readonly onChange: (value: string) => void;
}) {
  if (choices.length === 0) {
    return null;
  }
  return (
    <Select
      value={choice?.value ?? ''}
      onValueChange={next => next !== null && onChange(next)}
      items={choices.map(({ value, name }) => ({ value, label: name }))}
    >
      <SelectTrigger aria-label="Preview project" size="sm" title={choice?.label} className="max-w-56 min-w-0">
        <SelectValue placeholder="Select project" />
      </SelectTrigger>
      <SelectContent>
        {(['project', 'task'] as const).map((group) => {
          const members = choices.filter(candidate => candidate.group === group);
          return members.length === 0
            ? null
            : (
              <SelectGroup key={group}>
                <SelectLabel>{GROUP_TITLES[group]}</SelectLabel>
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

const STEP_TEXTS: Readonly<Record<PreviewPhase, { readonly failed: string; readonly log: string }>> = {
  setup: { failed: 'Installing what the app needs failed.', log: 'Installation log' },
  start: { failed: 'Starting the app failed.', log: 'Start log' },
  build: { failed: 'Building the app failed.', log: 'Build log' },
};

/**
 * Why a preview failed, in plain words, with the whole output of the step that failed to read or copy, a way to try
 * again, and a button that hands the composer a message asking the CEO to fix it.
 */
function FailureAlert({ view, project, task, onRetry, onDraft }: {
  readonly view: Extract<PreviewView, { status: 'failed' }>;
  readonly project: string;
  readonly task?: PreviewTask;
  readonly onRetry: () => void;
  readonly onDraft: (draft: string) => void;
}) {
  const step = view.phase;
  const texts = STEP_TEXTS[step];
  const logs = view.logs;
  const log = logs.join('\n');
  const error = view.error;
  const fix = () => onDraft(fixPreviewPrompt({ project, taskId: task?.taskId, step, error, logs, logsCut: view.logsCut }));

  return (
    <div role="alert" className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
      <div className="flex flex-col gap-1">
        <p className="font-medium text-destructive">The app couldn&apos;t start.</p>
        <p>{texts.failed}</p>
        <p className="text-xs text-muted-foreground">{error}</p>
      </div>
      {logs.length > 0 && (
        <details className="flex flex-col gap-2">
          <summary className="cursor-pointer text-xs text-muted-foreground">Show the log</summary>
          {view.logsCut && <p className="mt-2 text-xs text-muted-foreground">The beginning of the log was cut.</p>}
          <pre aria-label={texts.log} className="mt-2 max-h-72 overflow-auto font-mono text-xs whitespace-pre-wrap text-muted-foreground">{log}</pre>
          <CopyLogButton log={log} />
        </details>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={onRetry}>Try again</Button>
        <Button variant="outline" onClick={fix}>Request a fix</Button>
      </div>
    </div>
  );
}

function CopyLogButton({ log }: { readonly log: string }) {
  const { status, copy } = useCopyText(log);
  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" size="sm" onClick={copy}>{status === 'copied' ? 'Copied' : 'Copy the log'}</Button>
      {status === 'failed' && <span role="alert" className="text-xs text-destructive">Could not copy. Select the log and copy it by hand.</span>}
    </div>
  );
}

export const NOT_CONFIGURED_NOTICE = 'This app isn\'t ready to preview yet. The button below asks in the chat to set up the preview.';

export function Loading({ text }: { readonly text: string }) {
  return (
    <div role="status" className="m-auto flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" />
      {text}
    </div>
  );
}

function startingText(view: PreviewView, mode: PreviewMode): string {
  if (view.status !== 'starting') {
    return 'Starting the preview…';
  }
  if (view.phase === 'setup') {
    return 'Installing dependencies…';
  }
  return mode === 'bundled' ? 'Building the project…' : 'Starting the dev server…';
}

/**
 * What the panel shows for a preview that is not running: checking, not set up, starting, or failed. A running preview
 * is the `children`, which each panel draws its own way. The server keeps a set-up preview open, so there is no start
 * button: the only action on a preview is to try again after a failure or a refusal.
 */
/** Why the server would not answer about a preview, with a way to ask again when nothing else on the panel does. */
function RefusalAlert({ reason, onRetry }: { readonly reason: string; readonly onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
      <p className="font-medium text-destructive">The preview can&apos;t be shown right now.</p>
      <p className="text-xs text-muted-foreground">{reason}</p>
      {onRetry !== undefined && <Button className="self-start" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function PreviewBody({ view, refusal, project, task, mode, onRetry, onDraft, children }: {
  readonly view: PreviewView | null;
  readonly refusal: string | null;
  readonly project: string;
  readonly task?: PreviewTask;
  readonly mode: PreviewMode;
  readonly onRetry: () => void;
  readonly onDraft: (draft: string) => void;
  readonly children: ReactNode;
}) {
  if (view?.status === 'running') {
    return children;
  }
  let content: ReactNode = null;
  if (view === null) {
    content = refusal === null ? <Loading text="Checking the preview…" /> : null;
  } else if (!view.configured) {
    content = (
      <>
        <p className="text-sm text-muted-foreground">{NOT_CONFIGURED_NOTICE}</p>
        <Button variant="outline" onClick={() => onDraft(setUpPreviewPrompt(project))}>Ask to set up the preview</Button>
      </>
    );
  } else if (view.status === 'failed') {
    content = <FailureAlert view={view} project={project} task={task} onRetry={onRetry} onDraft={onDraft} />;
  } else {
    content = <Loading text={startingText(view, mode)} />;
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
      {refusal !== null && <RefusalAlert reason={refusal} onRetry={view === null ? onRetry : undefined} />}
      {content}
    </div>
  );
}
