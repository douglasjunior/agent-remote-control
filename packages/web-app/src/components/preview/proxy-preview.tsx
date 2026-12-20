import { ExternalLink, RotateCw } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useConnection } from '../../connection/connection-context.js';
import { useHost } from '../../host/host-context.js';
import { openPreviewInNewTab } from '../../preview/open-preview-in-new-tab.js';
import { previewTicketAddress } from '../../preview/request-preview-ticket.js';
import { IconButton } from '../icon-button.js';

import { PreviewCommandsButton } from './preview-commands-dialog.js';
import { Loading, Notice, NoticePanel, PreviewBody, RefusalAlert, ServiceSelect, Shell, TargetSelect } from './preview-parts.js';
import { PreviewVariablesButton } from './preview-variables-dialog.js';
import { type PreviewTarget, serviceStateOf } from './preview-view.js';
import { usePreviewTicket } from './use-preview-ticket.js';
import { usePreview } from './use-preview.js';
import { useTargetChoices, type PreviewTaskOption } from './use-target-choices.js';


type ProxyPreviewProps = {
  readonly id: string;
  readonly conversationId: string;
  readonly projects: readonly string[];
  readonly tasks: readonly PreviewTaskOption[];
  readonly defaultProject: string | null;
  readonly active?: boolean;
  /** Hands the composer of the conversation a draft message. */
  readonly onDraft: (draft: string) => void;
};

/**
 * The dev server of a project or of a task folder, loaded through the host's authenticated proxy. A page served over
 * https cannot frame the plain-HTTP proxy (mixed content), so it gets a notice instead.
 */
export function ProxyPreview(props: ProxyPreviewProps) {
  const { t } = useTranslation('preview');
  return location.protocol === 'https:'
    ? <NoticePanel id={props.id}>{t('notices.mixedContent')}</NoticePanel>
    : <ProxyFrame {...props} />;
}

function ProxyFrame({ id, conversationId, projects, tasks, defaultProject, active = true, onDraft }: ProxyPreviewProps) {
  const { t } = useTranslation('preview');
  const { kind, serverHostname } = useHost();
  const host = serverHostname();
  const { connection } = useConnection();
  const [frame, setFrame] = useState(0);
  const [opening, setOpening] = useState(false);
  const { choices, choice, select } = useTargetChoices(conversationId, projects, tasks, defaultProject, active);
  const { view, service, selectService, refusal, reloadCount, retry } = usePreview(conversationId, choice?.target ?? null, 'dev', active);
  const shown = serviceStateOf(view, service);
  const proxyPort = shown?.status === 'running' ? shown.proxyPort : undefined;
  const { ticket, error: ticketError, retry: retryTicket } = usePreviewTicket({
    target: choice?.target ?? null,
    service,
    host,
    port: proxyPort,
    refresh: `${frame}:${reloadCount}`,
    active,
  });
  const openInNewTab = async (target: PreviewTarget, name: string) => {
    setOpening(true);
    try {
      await openPreviewInNewTab(connection, { ...target, service: name, host });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setOpening(false);
    }
  };

  return (
    <Shell id={id}>
      <div className="flex min-h-[52px] items-center gap-2 border-b px-3 py-2">
        <h2 className="shrink-0 font-heading text-sm font-semibold">{t('panel.title')}</h2>
        <TargetSelect choices={choices} choice={choice} onChange={select} />
        <ServiceSelect previews={view?.previews ?? []} service={service} onChange={selectService} />
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {choice !== null && view?.configured === true && <PreviewCommandsButton project={choice.target.project} />}
          {choice !== null && view?.configured === true && <PreviewVariablesButton project={choice.target.project} />}
          {choice !== null && service !== null && proxyPort !== undefined && (
            <>
              <IconButton variant="ghost" size="icon" label={t('proxy.reload')} onClick={() => setFrame(current => current + 1)}>
                <RotateCw />
              </IconButton>
              <IconButton
                variant="ghost"
                size="icon"
                label={kind === 'desktop' ? t('proxy.openInBrowser') : t('proxy.openInNewTab')}
                disabled={opening}
                onClick={() => void openInNewTab(choice.target, service)}
              >
                <ExternalLink aria-hidden />
              </IconButton>
            </>
          )}
        </div>
      </div>
      {choice === null && <Notice>{t('notices.noApp')}</Notice>}
      {choice !== null && (
        <PreviewBody view={view} service={service} refusal={refusal} project={choice.target.project} task={choice.target.task} mode="dev" active={active} onRetry={retry} onDraft={onDraft}>
          {ticket !== null
            ? (
              <iframe
                key={`${ticket.port}:${ticket.ticket}`}
                src={previewTicketAddress(host, ticket)}
                title={t('frame.previewOf', { label: service === null ? choice.label : `${choice.label} · ${service}` })}
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                className="min-h-0 flex-1 bg-white"
              />
            )
            : ticketError !== null
              ? <div className="p-4"><RefusalAlert reason={ticketError} onRetry={retryTicket} /></div>
              : <Loading text={t('proxy.loading')} />}
        </PreviewBody>
      )}
    </Shell>
  );
}
