import { ExternalLink, Loader2, RotateCw, Square } from 'lucide-react';
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';

import { useConnection } from '../../connection/connection-context.js';
import { isLocalPage } from '../../lib/is-local-page.js';
import { ChoiceSelect } from '../artifacts/choice-select.js';
import { IconButton } from '../icon-button.js';
import { Button, buttonVariants } from '../ui/button.js';
import { Input } from '../ui/input.js';
import { Label } from '../ui/label.js';

import { usePreview, usePreviewTasks, type PreviewTarget, type PreviewView } from './use-preview.js';


const TARGET_KEY = 'arc.previewTarget';
const TASK_SEPARATOR = '#';
export const REMOTE_NOTICE = 'Preview is available on this computer; remote preview comes later.';

function readTarget(): string {
  try {
    return localStorage.getItem(TARGET_KEY) ?? '';
  } catch {
    return '';
  }
}

function rememberTarget(value: string): void {
  try {
    localStorage.setItem(TARGET_KEY, value);
  } catch {
    // Storage can be blocked; the choice then lasts until reload.
  }
}

/** A task of the conversation's board a preview may show once it has a folder. */
export type PreviewTaskOption = { readonly id: string; readonly title: string; readonly projectName: string };

type TargetChoice = { readonly value: string; readonly label: string; readonly target: PreviewTarget };

function Shell({ id, children }: { readonly id: string; readonly children: ReactNode }) {
  return (
    <aside id={id} aria-label="Preview" className="flex w-[clamp(320px,38vw,640px)] shrink-0 flex-col border-l">
      {children}
    </aside>
  );
}

function Notice({ children }: { readonly children: ReactNode }) {
  return <p className="m-auto max-w-xs px-6 text-center text-sm text-muted-foreground">{children}</p>;
}

/** The dev command of the project, which the preview runs with `{port}` replaced by the port it picks. */
function CommandForm({ view, onStart }: {
  readonly view: PreviewView | null;
  readonly onStart: (command?: string) => void;
}) {
  const saved = view?.devCommand ?? '';
  const [draft, setDraft] = useState(saved);
  const [seen, setSeen] = useState(saved);
  if (saved !== seen) {
    setSeen(saved);
    setDraft(saved);
  }
  const command = draft.trim();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onStart(command !== saved ? command : undefined);
  };

  return (
    <form onSubmit={submit} className="flex w-full flex-col gap-2">
      <Label htmlFor="preview-command" className="text-xs text-muted-foreground">Dev command</Label>
      <Input
        id="preview-command"
        value={draft}
        onChange={event => setDraft(event.target.value)}
        placeholder="npm run dev -- --port {port}"
        className="font-mono text-xs"
      />
      <p className="text-xs text-muted-foreground">
        Runs in the project folder. Put
        {'{port}'}
        {' '}
        where the dev server takes its port, and make it listen on 127.0.0.1.
      </p>
      <Button type="submit" disabled={command === ''}>Start preview</Button>
    </form>
  );
}

function LocalPreview({ id, conversationId, projects, tasks }: {
  readonly id: string;
  readonly conversationId: string;
  readonly projects: readonly string[];
  readonly tasks: readonly PreviewTaskOption[];
}) {
  const [stored, setStored] = useState(readTarget);
  const [frame, setFrame] = useState(0);
  const folderTaskIds = usePreviewTasks(conversationId, true, tasks.map(task => task.id).join(','));
  const choices = useMemo<readonly TargetChoice[]>(() => [
    ...projects.map(project => ({ value: project, label: project, target: { project } })),
    ...tasks
      .filter(task => folderTaskIds.includes(task.id) && projects.includes(task.projectName))
      .map(task => ({
        value: `${task.projectName}${TASK_SEPARATOR}${task.id}`,
        label: `${task.projectName} · ${task.id} ${task.title}`,
        target: { project: task.projectName, task: { conversationId, taskId: task.id } },
      })),
  ], [projects, tasks, folderTaskIds, conversationId]);
  const choice = choices.find(candidate => candidate.value === stored) ?? choices[0] ?? null;
  const project = choice?.target.project ?? null;
  const { view, refusal, start, stop } = usePreview(choice?.target ?? null, 'dev', true);
  const status = view?.status ?? 'stopped';
  const live = status === 'starting' || status === 'running';

  return (
    <Shell id={id}>
      <div className="flex min-h-[52px] items-center gap-2 border-b px-3 py-2">
        <h2 className="font-heading text-sm font-semibold">Preview</h2>
        {choice !== null && (
          <ChoiceSelect
            label="Preview project"
            size="sm"
            value={choice.value}
            choices={choices}
            onChange={(value) => {
              setStored(value);
              rememberTarget(value);
            }}
            className="max-w-56"
          />
        )}
        <div className="ml-auto flex items-center gap-1">
          {status === 'running' && view?.url !== undefined && (
            <>
              <IconButton variant="ghost" size="icon-sm" label="Reload preview" onClick={() => setFrame(current => current + 1)}>
                <RotateCw />
              </IconButton>
              <a
                href={view.url}
                target="_blank"
                rel="noreferrer"
                aria-label="Open preview in a new tab"
                title="Open preview in a new tab"
                className={buttonVariants({ variant: 'ghost', size: 'icon-sm' })}
              >
                <ExternalLink aria-hidden />
              </a>
            </>
          )}
          {live && (
            <IconButton variant="ghost" size="icon-sm" label="Stop preview" onClick={stop}>
              <Square />
            </IconButton>
          )}
        </div>
      </div>
      {project === null && <Notice>There is no project yet. Create one from the home screen to preview it here.</Notice>}
      {project !== null && status === 'running' && view?.url !== undefined && (
        <iframe
          key={`${view.url}:${frame}`}
          src={view.url}
          title={`Preview of ${choice?.label}`}
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          className="min-h-0 flex-1 bg-white"
        />
      )}
      {project !== null && status === 'starting' && (
        <div role="status" className="m-auto flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" />
          Starting the dev server…
        </div>
      )}
      {project !== null && !live && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          {status === 'failed' && (
            <div role="alert" className="flex flex-col gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
              <p className="font-medium text-destructive">{view?.error}</p>
              {view?.logs !== undefined && view.logs.length > 0 && (
                <pre aria-label="Last lines of the dev server" className="max-h-56 overflow-auto font-mono text-xs whitespace-pre-wrap text-muted-foreground">{view.logs.join('\n')}</pre>
              )}
            </div>
          )}
          {refusal !== null && <p role="alert" className="text-sm text-destructive">{refusal}</p>}
          <CommandForm key={choice?.value} view={view} onStart={command => start(command === undefined ? {} : { command })} />
        </div>
      )}
    </Shell>
  );
}

/** The dev server of a project or of one of its task folders beside the chat; it needs a page opened on the machine that runs it. */
export function PreviewPanel({ id, conversationId, projects, tasks }: {
  readonly id: string;
  readonly conversationId: string;
  readonly projects: readonly string[];
  readonly tasks: readonly PreviewTaskOption[];
}) {
  const { transport } = useConnection();

  return transport === 'websocket' && isLocalPage()
    ? <LocalPreview id={id} conversationId={conversationId} projects={projects} tasks={tasks} />
    : (
      <Shell id={id}>
        <div className="flex min-h-[52px] items-center border-b px-3 py-2">
          <h2 className="font-heading text-sm font-semibold">Preview</h2>
        </div>
        <Notice>{REMOTE_NOTICE}</Notice>
      </Shell>
    );
}
