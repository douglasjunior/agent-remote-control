import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useConnection } from '../../connection/connection-context.js';
import { useHost } from '../../host/host-context.js';
import { openPreviewInNewTab } from '../../preview/open-preview-in-new-tab.js';
import { previewProxyOrigin, previewTicketAddress } from '../../preview/request-preview-ticket.js';
import { DropdownMenuItem } from '../ui/dropdown-menu.js';

import { PageFrame } from './page-frame.js';
import { PreviewBar } from './preview-bar.js';
import { Loading, Notice, NoticePanel, PreviewBody, RefusalAlert, Shell } from './preview-parts.js';
import { type PreviewTarget, serviceStateOf } from './preview-view.js';
import { usePreviewPage } from './use-preview-page.js';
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
  const [opening, setOpening] = useState(false);
  const { choices, choice, select } = useTargetChoices(conversationId, projects, tasks, defaultProject, active);
  const { view, previews, service, selectService, refusal, reloadCount, retry } = usePreview(conversationId, choice?.target ?? null, 'dev', active);
  const shown = serviceStateOf(view, service);
  const proxyPort = shown?.status === 'running' ? shown.proxyPort : undefined;
  const page = usePreviewPage(choice === null || service === null ? null : `${choice.value}|${service}`, proxyPort === undefined ? null : previewProxyOrigin(host, proxyPort));
  const { ticket, error: ticketError, retry: retryTicket } = usePreviewTicket({
    target: choice?.target ?? null,
    service,
    host,
    port: proxyPort,
    refresh: `${page.loads}:${reloadCount}`,
    active,
  });
  const openInNewTab = async (target: PreviewTarget, name: string) => {
    setOpening(true);
    try {
      await openPreviewInNewTab(connection, { ...target, service: name, host }, page.path);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setOpening(false);
    }
  };

  return (
    <Shell id={id}>
      <PreviewBar
        choices={choices}
        choice={choice}
        onSelect={select}
        previews={previews}
        service={service}
        onSelectService={selectService}
        page={page}
        running={proxyPort !== undefined}
        menuItems={choice !== null && service !== null && proxyPort !== undefined && (
          <DropdownMenuItem disabled={opening} onClick={() => void openInNewTab(choice.target, service)}>
            <ExternalLink aria-hidden />
            {kind === 'desktop' ? t('proxy.openInBrowser') : t('proxy.openInNewTab')}
          </DropdownMenuItem>
        )}
      />
      {choice === null && <Notice>{t('notices.noApp')}</Notice>}
      {choice !== null && (
        <PreviewBody view={view} service={service} refusal={refusal} project={choice.target.project} task={choice.target.task} mode="dev" active={active} onRetry={retry} onDraft={onDraft}>
          {ticket !== null
            ? (
              <PageFrame
                key={`${ticket.port}:${ticket.ticket}`}
                frame={page.frame}
                address={previewTicketAddress(host, ticket, page.path)}
                label={service === null ? choice.label : `${choice.label} · ${service}`}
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
