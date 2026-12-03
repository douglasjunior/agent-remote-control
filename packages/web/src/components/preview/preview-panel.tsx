import { ExternalLink, Loader2, RotateCw, Square } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';

import { useConnection } from '../../connection/connection-context.js';
import { isLocalPage } from '../../lib/is-local-page.js';
import { ChoiceSelect } from '../artifacts/choice-select.js';
import { IconButton } from '../icon-button.js';
import { Button, buttonVariants } from '../ui/button.js';
import { Input } from '../ui/input.js';
import { Label } from '../ui/label.js';

import { usePreview, type PreviewView } from './use-preview.js';


const PROJECT_KEY = 'arc.previewProject';
export const REMOTE_NOTICE = 'Preview is available on this computer; remote preview comes later.';

function readProject(): string {
  try {
    return localStorage.getItem(PROJECT_KEY) ?? '';
  } catch {
    return '';
  }
}

function rememberProject(project: string): void {
  try {
    localStorage.setItem(PROJECT_KEY, project);
  } catch {
    // Storage can be blocked; the choice then lasts until reload.
  }
}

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

function LocalPreview({ id, projects }: { readonly id: string; readonly projects: readonly string[] }) {
  const [stored, setStored] = useState(readProject);
  const [frame, setFrame] = useState(0);
  const project = projects.includes(stored) ? stored : projects[0] ?? null;
  const { view, refusal, start, stop } = usePreview(project, true);
  const status = view?.status ?? 'stopped';
  const live = status === 'starting' || status === 'running';

  return (
    <Shell id={id}>
      <div className="flex min-h-[52px] items-center gap-2 border-b px-3 py-2">
        <h2 className="font-heading text-sm font-semibold">Preview</h2>
        {project !== null && (
          <ChoiceSelect
            label="Preview project"
            size="sm"
            value={project}
            choices={projects.map(name => ({ value: name, label: name }))}
            onChange={(name) => {
              setStored(name);
              rememberProject(name);
            }}
            className="max-w-40"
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
          title={`Preview of ${project}`}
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
          <CommandForm key={project} view={view} onStart={start} />
        </div>
      )}
    </Shell>
  );
}

/** The dev server of a project beside the chat; it needs a page opened on the machine that runs it. */
export function PreviewPanel({ id, projects }: { readonly id: string; readonly projects: readonly string[] }) {
  const { transport } = useConnection();

  return transport === 'websocket' && isLocalPage()
    ? <LocalPreview id={id} projects={projects} />
    : (
      <Shell id={id}>
        <div className="flex min-h-[52px] items-center border-b px-3 py-2">
          <h2 className="font-heading text-sm font-semibold">Preview</h2>
        </div>
        <Notice>{REMOTE_NOTICE}</Notice>
      </Shell>
    );
}
