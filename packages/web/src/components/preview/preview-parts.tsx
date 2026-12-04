import { useState, type FormEvent, type ReactNode } from 'react';

import { ChoiceSelect } from '../artifacts/choice-select.js';
import { Button } from '../ui/button.js';
import { Input } from '../ui/input.js';
import { Label } from '../ui/label.js';

import type { PreviewView } from './use-preview.js';
import type { TargetChoice } from './use-target-choices.js';


/** A task of the conversation's board a preview may show once it has a folder. */
export function Shell({ id, children }: { readonly id: string; readonly children: ReactNode }) {
  return (
    <aside id={id} aria-label="Preview" className="flex w-[clamp(320px,38vw,640px)] shrink-0 flex-col border-l">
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

export function TargetSelect({ choices, choice, onChange }: {
  readonly choices: readonly TargetChoice[];
  readonly choice: TargetChoice | null;
  readonly onChange: (value: string) => void;
}) {
  return choices.length === 0
    ? null
    : <ChoiceSelect label="Preview project" size="sm" value={choice?.value ?? ''} placeholder="Select project" choices={choices} onChange={onChange} className="max-w-56" />;
}

/** Why a preview failed, with the last lines the process wrote. */
export function FailureAlert({ view, what }: { readonly view: PreviewView | null; readonly what: string }) {
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
      <p className="font-medium text-destructive">{view?.error}</p>
      {view?.logs !== undefined && view.logs.length > 0 && (
        <pre aria-label={`Last lines of the ${what}`} className="max-h-56 overflow-auto font-mono text-xs whitespace-pre-wrap text-muted-foreground">{view.logs.join('\n')}</pre>
      )}
    </div>
  );
}

function recordedLabel(recordedBy: string): string {
  if (recordedBy === 'template') {
    return 'Last changed by the project template';
  }
  return recordedBy === 'user' ? 'Last changed by you' : `Last changed by ${recordedBy}`;
}

function RecordedBy({ view }: { readonly view: PreviewView | null }) {
  return view?.recordedBy ? <p className="text-xs text-muted-foreground">{recordedLabel(view.recordedBy)}</p> : null;
}

/** The dev command of the project, which the preview runs with `{port}` replaced by the port it picks. */
export function CommandForm({ view, onStart }: {
  readonly view: PreviewView | null;
  readonly onStart: (options: { setupCommand?: string | null; command?: string }) => void;
}) {
  const saved = view?.devCommand ?? '';
  const savedSetup = view?.setupCommand ?? '';
  const [draft, setDraft] = useState(saved);
  const [setup, setSetup] = useState(savedSetup);
  const [seen, setSeen] = useState(`${saved}\n${savedSetup}`);
  if (`${saved}\n${savedSetup}` !== seen) {
    setSeen(`${saved}\n${savedSetup}`);
    setDraft(saved);
    setSetup(savedSetup);
  }
  const command = draft.trim();
  const setupCommand = setup.trim();
  const location = view?.workingDir ? `Runs in ${view.workingDir}` : 'Runs in the project folder';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onStart({
      ...(setupCommand !== savedSetup && { setupCommand: setupCommand === '' ? null : setupCommand }),
      ...(command !== saved && { command }),
    });
  };

  return (
    <form onSubmit={submit} className="flex w-full flex-col gap-2">
      <RecordedBy view={view} />
      <Label htmlFor="preview-dev-setup-command" className="text-xs text-muted-foreground">Setup command (optional)</Label>
      <Input
        id="preview-dev-setup-command"
        value={setup}
        onChange={event => setSetup(event.target.value)}
        placeholder="pnpm install"
        className="font-mono text-xs"
      />
      <Label htmlFor="preview-command" className="text-xs text-muted-foreground">Dev command</Label>
      <Input
        id="preview-command"
        value={draft}
        onChange={event => setDraft(event.target.value)}
        placeholder="npm run dev -- --port {port}"
        className="font-mono text-xs"
      />
      <p className="text-xs text-muted-foreground">
        {location}
        . Put
        {' '}
        <code>{'{port}'}</code>
        {' '}
        where the dev server takes its port, and make it listen on 127.0.0.1.
      </p>
      <Button type="submit" disabled={command === ''}>Start preview</Button>
    </form>
  );
}

/** The build command of the project and the folder it writes, which the bundled preview builds and serves. */
export function BuildForm({ view, onStart }: {
  readonly view: PreviewView | null;
  readonly onStart: (options: { setupCommand?: string | null; buildCommand?: string; outputDir?: string }) => void;
}) {
  const savedSetup = view?.setupCommand ?? '';
  const savedCommand = view?.buildCommand ?? '';
  const savedOutput = view?.outputDir ?? 'dist';
  const [setup, setSetup] = useState(savedSetup);
  const [command, setCommand] = useState(savedCommand);
  const [output, setOutput] = useState(savedOutput);
  const [seen, setSeen] = useState(`${savedSetup}\n${savedCommand}\n${savedOutput}`);
  if (seen !== `${savedSetup}\n${savedCommand}\n${savedOutput}`) {
    setSeen(`${savedSetup}\n${savedCommand}\n${savedOutput}`);
    setSetup(savedSetup);
    setCommand(savedCommand);
    setOutput(savedOutput);
  }
  const setupCommand = setup.trim();
  const buildCommand = command.trim();
  const outputDir = output.trim();
  const location = view?.workingDir ? `Runs in ${view.workingDir}` : 'Runs in the project folder';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onStart({
      ...(setupCommand !== savedSetup && { setupCommand: setupCommand === '' ? null : setupCommand }),
      ...(buildCommand !== savedCommand && { buildCommand }),
      ...(outputDir !== (view?.outputDir ?? '') && outputDir !== '' && { outputDir }),
    });
  };

  return (
    <form onSubmit={submit} className="flex w-full flex-col gap-2">
      <RecordedBy view={view} />
      <Label htmlFor="preview-build-setup-command" className="text-xs text-muted-foreground">Setup command (optional)</Label>
      <Input
        id="preview-build-setup-command"
        value={setup}
        onChange={event => setSetup(event.target.value)}
        placeholder="pnpm install"
        className="font-mono text-xs"
      />
      <Label htmlFor="preview-build-command" className="text-xs text-muted-foreground">Build command</Label>
      <Input
        id="preview-build-command"
        value={command}
        onChange={event => setCommand(event.target.value)}
        placeholder="npm run build"
        className="font-mono text-xs"
      />
      <Label htmlFor="preview-output-dir" className="text-xs text-muted-foreground">Output folder</Label>
      <Input
        id="preview-output-dir"
        value={output}
        onChange={event => setOutput(event.target.value)}
        placeholder="dist"
        className="font-mono text-xs"
      />
      <p className="text-xs text-muted-foreground">
        {location}
        ; the folder it writes holds the page the preview shows.
      </p>
      <Button type="submit" disabled={buildCommand === '' || outputDir === ''}>Build and start preview</Button>
    </form>
  );
}
