import { Hammer } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { IconButton } from '../icon-button.js';
import { Label } from '../ui/label.js';
import { Switch } from '../ui/switch.js';

import { PreviewCommandsButton } from './preview-commands-dialog.js';
import { Loading, Notice, PreviewBody, ServiceSelect, Shell, TargetSelect } from './preview-parts.js';
import { PreviewVariablesButton } from './preview-variables-dialog.js';
import { serviceStateOf } from './preview-view.js';
import { TunnelFrame } from './tunnel-frame.js';
import { usePreviewOrigin } from './use-preview-origin.js';
import { usePreview } from './use-preview.js';
import { useTargetChoices, type PreviewTaskOption } from './use-target-choices.js';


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
  const { t } = useTranslation('preview');
  const host = usePreviewOrigin(active);
  const { choices, choice, select } = useTargetChoices(conversationId, projects, tasks, defaultProject, active);
  const [live, setLive] = useState(false);
  const mode = live ? 'dev' : 'bundled';
  const { view, service, selectService, refusal, reloadCount, retry, rebuild } = usePreview(conversationId, choice?.target ?? null, mode, active && host.status === 'ready' && host.origin !== null);
  const shown = serviceStateOf(view, service);

  return (
    <Shell id={id}>
      <div className="flex min-h-[52px] items-center gap-2 border-b px-3 py-2">
        <h2 className="shrink-0 font-heading text-sm font-semibold">{t('panel.title')}</h2>
        <TargetSelect choices={choices} choice={choice} onChange={select} />
        <ServiceSelect previews={view?.previews ?? []} service={service} onChange={selectService} />
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {choice !== null && view?.configured === true && <PreviewCommandsButton project={choice.target.project} />}
          {choice !== null && view?.configured === true && <PreviewVariablesButton project={choice.target.project} />}
          <Label className="gap-1.5 text-xs font-normal text-muted-foreground">
            {t('tunnel.liveReload')}
            <Switch size="sm" checked={live} onCheckedChange={setLive} aria-label={t('tunnel.liveReload')} />
          </Label>
          {shown?.status === 'running' && mode === 'bundled' && (
            <IconButton variant="ghost" size="icon-sm" label={t('tunnel.refresh')} onClick={rebuild}>
              <Hammer />
            </IconButton>
          )}
        </div>
      </div>
      {host.status === 'loading' && <Loading text={t('tunnel.checkingServer')} />}
      {host.status === 'failed' && <Notice>{t('notices.hostFailed')}</Notice>}
      {host.status === 'ready' && host.origin === null && <Notice>{t('notices.notSetUp')}</Notice>}
      {host.status === 'ready' && host.origin !== null && choice === null && <Notice>{t('notices.noApp')}</Notice>}
      {host.status === 'ready' && host.origin !== null && choice !== null && (
        <>
          <PreviewBody
            view={view}
            service={service}
            refusal={refusal}
            project={choice.target.project}
            task={choice.target.task}
            mode={mode}
            active={active}
            onRetry={retry}
            onDraft={onDraft}
          >
            {shown?.status === 'running' && (
              <TunnelFrame
                key={`${choice.value}|${mode}|${shown.name}`}
                origin={host.origin}
                project={choice.target.project}
                task={choice.target.task}
                mode={mode}
                service={shown.name}
                revision={shown.revision}
                reloadCount={reloadCount}
                label={`${choice.label} · ${shown.name}`}
              />
            )}
          </PreviewBody>
        </>
      )}
    </Shell>
  );
}
