import { Hammer, Loader2, Square } from 'lucide-react';
import { useState } from 'react';

import { IconButton } from '../icon-button.js';
import { Label } from '../ui/label.js';
import { Switch } from '../ui/switch.js';

import { BuildForm, CommandForm, FailureAlert, Notice, Shell, TargetSelect } from './preview-parts.js';
import { TunnelFrame } from './tunnel-frame.js';
import { usePreviewOrigin } from './use-preview-origin.js';
import { usePreview } from './use-preview.js';
import { useTargetChoices, type PreviewTaskOption } from './use-target-choices.js';


export const NOT_SET_UP_NOTICE = 'Remote preview is not set up on this server. Its administrator sets P2P_PREVIEW_ORIGIN.';
export const HOST_FAILED_NOTICE = 'Could not ask this server whether it shows previews.';

/**
 * A project or task preview over the direct connection to the host. The host builds the project and serves what the build
 * wrote, which loads in a few requests; the switch turns on the dev server with hot reload, which suits a fast network.
 */
export function TunnelPreview({ id, conversationId, projects, tasks, defaultProject }: {
  readonly id: string;
  readonly conversationId: string;
  readonly projects: readonly string[];
  readonly tasks: readonly PreviewTaskOption[];
  readonly defaultProject: string | null;
}) {
  const host = usePreviewOrigin(true);
  const { choices, choice, select } = useTargetChoices(conversationId, projects, tasks, defaultProject);
  const [live, setLive] = useState(false);
  const mode = live ? 'dev' : 'bundled';
  const { view, refusal, start, stop, rebuild } = usePreview(choice?.target ?? null, mode, host.status === 'ready' && host.origin !== null);
  const status = view?.status ?? 'stopped';
  const running = status === 'running';
  const starting = status === 'starting';

  return (
    <Shell id={id}>
      <div className="flex min-h-[52px] items-center gap-2 border-b px-3 py-2">
        <h2 className="font-heading text-sm font-semibold">Preview</h2>
        <TargetSelect choices={choices} choice={choice} onChange={select} />
        <div className="ml-auto flex items-center gap-1">
          <Label className="gap-1.5 text-xs font-normal text-muted-foreground">
            Live reload
            <Switch size="sm" checked={live} onCheckedChange={setLive} aria-label="Live reload" />
          </Label>
          {running && mode === 'bundled' && (
            <IconButton variant="ghost" size="icon-sm" label="Refresh preview" onClick={rebuild}>
              <Hammer />
            </IconButton>
          )}
          {(running || starting) && (
            <IconButton variant="ghost" size="icon-sm" label="Stop preview" onClick={stop}>
              <Square />
            </IconButton>
          )}
        </div>
      </div>
      {host.status === 'loading' && <Loading text="Checking the server…" />}
      {host.status === 'failed' && <Notice>{HOST_FAILED_NOTICE}</Notice>}
      {host.status === 'ready' && host.origin === null && <Notice>{NOT_SET_UP_NOTICE}</Notice>}
      {host.status === 'ready' && host.origin !== null && choice === null && <Notice>No app yet</Notice>}
      {host.status === 'ready' && host.origin !== null && choice !== null && (
        <>
          {starting && <Loading text={view?.phase === 'setup' ? 'Installing dependencies…' : mode === 'bundled' ? 'Building the project…' : 'Starting the dev server…'} />}
          {running && (
            <TunnelFrame
              key={choice.value + mode}
              origin={host.origin}
              project={choice.target.project}
              task={choice.target.task}
              mode={mode}
              revision={view?.revision ?? 0}
              label={choice.label}
            />
          )}
          {!running && !starting && (
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
              {status === 'failed' && <FailureAlert view={view} what={mode === 'bundled' ? 'build' : 'dev server'} />}
              {refusal !== null && <p role="alert" className="text-sm text-destructive">{refusal}</p>}
              {mode === 'bundled'
                ? <BuildForm key={choice.value} view={view} onStart={start} />
                : <CommandForm key={choice.value} view={view} onStart={start} />}
            </div>
          )}
        </>
      )}
    </Shell>
  );
}

function Loading({ text }: { readonly text: string }) {
  return (
    <div role="status" className="m-auto flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" />
      {text}
    </div>
  );
}
