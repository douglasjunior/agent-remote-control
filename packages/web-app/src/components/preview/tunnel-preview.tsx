import { Hammer, Zap } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { DropdownMenuCheckboxItem, DropdownMenuItem } from '../ui/dropdown-menu.js';

import { PreviewBar } from './preview-bar.js';
import { Loading, Notice, PreviewBody, Shell } from './preview-parts.js';
import { serviceStateOf } from './preview-view.js';
import { TunnelFrame } from './tunnel-frame.js';
import { usePreviewOrigin } from './use-preview-origin.js';
import { usePreviewPage } from './use-preview-page.js';
import { usePreview } from './use-preview.js';
import { useTargetChoices, type PreviewTaskOption } from './use-target-choices.js';


/**
 * A project or task preview over the direct connection to the host. The host builds the project and serves what the build
 * wrote, which loads in a few requests; the switch turns on the dev server with hot reload, which suits a fast network
 * and is the only way to show a web service without a build.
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
  const liveOnlyId = useId();
  const { mode, liveOnly, view, previews, service, selectService, refusal, reloadCount, retry, rebuild } = usePreview(conversationId, choice?.target ?? null, live ? 'dev' : 'bundled', active && host.status === 'ready' && host.origin !== null);
  const shown = serviceStateOf(view, service);
  const running = shown?.status === 'running';
  const note = liveOnly ? t('tunnel.liveOnlyNote', { name: service }) : undefined;
  const page = usePreviewPage(choice === null || service === null ? null : `${choice.value}|${service}`, host.status === 'ready' ? host.origin : null);

  return (
    <Shell id={id}>
      <PreviewBar
        choices={choices}
        choice={choice}
        onSelect={select}
        previews={previews}
        service={service}
        marksLive
        onSelectService={selectService}
        page={page}
        running={running}
        menuItems={(
          <>
            <DropdownMenuCheckboxItem checked={mode === 'dev'} disabled={liveOnly} onCheckedChange={setLive} aria-label={t('tunnel.liveReload')} aria-describedby={liveOnly ? liveOnlyId : undefined}>
              <Zap aria-hidden />
              <span className="flex flex-col">
                {t('tunnel.liveReload')}
                {liveOnly && <span id={liveOnlyId} className="text-xs">{t('tunnel.liveOnly')}</span>}
              </span>
            </DropdownMenuCheckboxItem>
            {running && mode === 'bundled' && (
              <DropdownMenuItem onClick={rebuild}>
                <Hammer aria-hidden />
                {t('tunnel.rebuild')}
              </DropdownMenuItem>
            )}
          </>
        )}
      />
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
            note={note}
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
                page={page}
                note={note}
                label={`${choice.label} · ${shown.name}`}
              />
            )}
          </PreviewBody>
        </>
      )}
    </Shell>
  );
}
