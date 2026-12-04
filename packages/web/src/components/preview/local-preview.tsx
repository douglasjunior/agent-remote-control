import { ExternalLink, Loader2, RotateCw, Square } from 'lucide-react';
import { useState } from 'react';

import { IconButton } from '../icon-button.js';
import { buttonVariants } from '../ui/button.js';

import { CommandForm, FailureAlert, Notice, Shell, TargetSelect } from './preview-parts.js';
import { usePreview } from './use-preview.js';
import { useTargetChoices, type PreviewTaskOption } from './use-target-choices.js';


/** The dev server of a project or of a task folder, in a frame that loads it straight from this computer. */
export function LocalPreview({ id, conversationId, projects, tasks, defaultProject }: {
  readonly id: string;
  readonly conversationId: string;
  readonly projects: readonly string[];
  readonly tasks: readonly PreviewTaskOption[];
  readonly defaultProject: string | null;
}) {
  const [frame, setFrame] = useState(0);
  const { choices, choice, select } = useTargetChoices(conversationId, projects, tasks, defaultProject);
  const { view, refusal, start, stop } = usePreview(choice?.target ?? null, 'dev', true);
  const status = view?.status ?? 'stopped';
  const live = status === 'starting' || status === 'running';

  return (
    <Shell id={id}>
      <div className="flex min-h-[52px] items-center gap-2 border-b px-3 py-2">
        <h2 className="font-heading text-sm font-semibold">Preview</h2>
        <TargetSelect choices={choices} choice={choice} onChange={select} />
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
      {choice === null && <Notice>No app yet</Notice>}
      {choice !== null && status === 'running' && view?.url !== undefined && (
        <iframe
          key={`${view.url}:${frame}`}
          src={view.url}
          title={`Preview of ${choice.label}`}
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          className="min-h-0 flex-1 bg-white"
        />
      )}
      {choice !== null && status === 'starting' && (
        <div role="status" className="m-auto flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" />
          {view?.phase === 'setup' ? 'Installing dependencies…' : 'Starting the dev server…'}
        </div>
      )}
      {choice !== null && !live && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          {status === 'failed' && <FailureAlert view={view} what="dev server" />}
          {refusal !== null && <p role="alert" className="text-sm text-destructive">{refusal}</p>}
          <CommandForm key={choice.value} view={view} onStart={start} />
        </div>
      )}
    </Shell>
  );
}
