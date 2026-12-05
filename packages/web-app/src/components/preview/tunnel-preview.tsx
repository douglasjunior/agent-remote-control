import { Hammer } from 'lucide-react';
import { useState } from 'react';

import { IconButton } from '../icon-button.js';
import { Label } from '../ui/label.js';
import { Switch } from '../ui/switch.js';

import { Loading, Notice, PreviewBody, Shell, TargetSelect } from './preview-parts.js';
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
export function TunnelPreview({ id, conversationId, projects, tasks, defaultProject, active = true, onDraft }: {
  readonly id: string;
  readonly conversationId: string;
  readonly projects: readonly string[];
  readonly tasks: readonly PreviewTaskOption[];
  readonly defaultProject: string | null;
  readonly active?: boolean;
  /** Hands the composer of the conversation a draft message. */
  readonly onDraft: (draft: string) => void;
}) {
  const host = usePreviewOrigin(active);
  const { choices, choice, select } = useTargetChoices(conversationId, projects, tasks, defaultProject, active);
  const [live, setLive] = useState(false);
  const mode = live ? 'dev' : 'bundled';
  const { view, refusal, reloadCount, retry, rebuild } = usePreview(choice?.target ?? null, mode, active && host.status === 'ready' && host.origin !== null);
  const running = view?.status === 'running';

  return (
    <Shell id={id}>
      <div className="flex min-h-[52px] items-center gap-2 border-b px-3 py-2">
        <h2 className="shrink-0 font-heading text-sm font-semibold">Preview</h2>
        <TargetSelect choices={choices} choice={choice} onChange={select} />
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <Label className="gap-1.5 text-xs font-normal text-muted-foreground">
            Live reload
            <Switch size="sm" checked={live} onCheckedChange={setLive} aria-label="Live reload" />
          </Label>
          {running && mode === 'bundled' && (
            <IconButton variant="ghost" size="icon-sm" label="Refresh preview" onClick={rebuild}>
              <Hammer />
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
          <PreviewBody
            view={view}
            refusal={refusal}
            project={choice.target.project}
            task={choice.target.task}
            mode={mode}
            onRetry={retry}
            onDraft={onDraft}
          >
            <TunnelFrame
              key={choice.value + mode}
              origin={host.origin}
              project={choice.target.project}
              task={choice.target.task}
              mode={mode}
              revision={view?.revision ?? 0}
              reloadCount={reloadCount}
              label={choice.label}
            />
          </PreviewBody>
        </>
      )}
    </Shell>
  );
}
