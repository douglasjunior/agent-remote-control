import type { PreviewTask } from '@agent-remote-control/protocol/preview';
import { ExternalLink, RotateCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useConnection } from '../../connection/connection-context.js';
import { serverHostname } from '../../lib/desktop-app.js';
import { IconButton } from '../icon-button.js';

import { Loading, Notice, NoticePanel, PreviewBody, Shell, TargetSelect } from './preview-parts.js';
import { PreviewTicketRefusedError, requestPreviewTicket } from './request-preview-ticket.js';
import { usePreview } from './use-preview.js';
import { useTargetChoices, type PreviewTaskOption } from './use-target-choices.js';


type IssuedTicket = {
  readonly project: string;
  readonly task?: PreviewTask;
  readonly port: number;
  readonly ticket: string;
  readonly frame: string;
};

/** The proxy is plain HTTP on a port of the host the page was opened from, which a page served over https cannot frame. */
function proxyOrigin(host: string, port: number): string {
  return `http://${host}:${port}`;
}

/** The proxy redeems the ticket for a session cookie of whoever loads this address, then redirects without it. */
function ticketUrl(host: string, port: number, ticket: string): string {
  return `${proxyOrigin(host, port)}/?__arc_ticket=${encodeURIComponent(ticket)}`;
}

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
  const host = serverHostname();
  const { connection, status: connectionStatus } = useConnection();
  const [frame, setFrame] = useState(0);
  const [ticket, setTicket] = useState<IssuedTicket | null>(null);
  const [opening, setOpening] = useState(false);
  const { choices, choice, select } = useTargetChoices(conversationId, projects, tasks, defaultProject, active);
  const { view, refusal, reloadCount, retry } = usePreview(choice?.target ?? null, 'dev', active);
  const frameKey = `${frame}:${reloadCount}`;
  const proxyPort = view?.status === 'running' ? view.proxyPort : undefined;
  const targetProject = choice?.target.project;
  const targetConversationId = choice?.target.task?.conversationId;
  const targetTaskId = choice?.target.task?.taskId;
  const activeTicket = targetProject !== undefined && proxyPort !== undefined && ticket !== null
    && ticket.port === proxyPort && ticket.frame === frameKey && ticket.project === targetProject
    && ticket.task?.conversationId === targetConversationId && ticket.task?.taskId === targetTaskId
    ? ticket
    : null;

  if (proxyPort === undefined && ticket !== null) {
    setTicket(null);
  }

  useEffect(() => {
    if (!active || connectionStatus !== 'open' || targetProject === undefined || proxyPort === undefined || activeTicket !== null) {
      return undefined;
    }
    const targetTask = targetConversationId !== undefined && targetTaskId !== undefined
      ? { conversationId: targetConversationId, taskId: targetTaskId }
      : undefined;
    const controller = new AbortController();
    requestPreviewTicket(connection, { project: targetProject, task: targetTask, host }, controller.signal).then(
      issued => setTicket({ project: targetProject, task: targetTask, port: issued.port, ticket: issued.ticket, frame: frameKey }),
      () => undefined,
    );
    return () => controller.abort();
  }, [active, activeTicket, connection, connectionStatus, host, targetProject, targetConversationId, targetTaskId, proxyPort, frameKey]);
  const openInNewTab = async () => {
    // Only offered while the preview runs, so the target and its port exist. The blank window opens inside the click,
    // which popup blockers allow; the ticket then sets its address. The desktop app denies the blank window and sends
    // the final address to the system browser, so there the address opens on its own.
    const popup = window.open('', '_blank');
    if (popup !== null) {
      popup.opener = null;
    }
    setOpening(true);
    try {
      const targetTask = targetConversationId !== undefined && targetTaskId !== undefined
        ? { conversationId: targetConversationId, taskId: targetTaskId }
        : undefined;
      const fresh = await requestPreviewTicket(connection, { project: targetProject!, task: targetTask, host });
      const url = ticketUrl(host, fresh.port, fresh.ticket);
      if (popup !== null) {
        popup.location.href = url;
      } else {
        window.open(url, '_blank', 'noopener');
      }
    } catch (error) {
      popup?.close();
      if (error instanceof PreviewTicketRefusedError) {
        toast.error(error.message);
      }
    } finally {
      setOpening(false);
    }
  };
  const baseUrl = proxyPort !== undefined ? proxyOrigin(host, proxyPort) : undefined;
  const frameUrl = activeTicket !== null ? ticketUrl(host, activeTicket.port, activeTicket.ticket) : undefined;

  return (
    <Shell id={id}>
      <div className="flex min-h-[52px] items-center gap-2 border-b px-3 py-2">
        <h2 className="shrink-0 font-heading text-sm font-semibold">{t('panel.title')}</h2>
        <TargetSelect choices={choices} choice={choice} onChange={select} />
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {baseUrl !== undefined && (
            <>
              <IconButton variant="ghost" size="icon" label={t('proxy.reload')} onClick={() => setFrame(current => current + 1)}>
                <RotateCw />
              </IconButton>
              <IconButton
                variant="ghost"
                size="icon"
                label={t('proxy.openInNewTab')}
                disabled={opening}
                onClick={() => void openInNewTab()}
              >
                <ExternalLink aria-hidden />
              </IconButton>
            </>
          )}
        </div>
      </div>
      {choice === null && <Notice>{t('notices.noApp')}</Notice>}
      {choice !== null && (
        <PreviewBody view={view} refusal={refusal} project={choice.target.project} task={choice.target.task} mode="dev" onRetry={retry} onDraft={onDraft}>
          {frameUrl !== undefined
            ? (
              <iframe
                key={`${activeTicket!.port}:${activeTicket!.ticket}:${frameKey}`}
                src={frameUrl}
                title={t('frame.previewOf', { label: choice.label })}
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                className="min-h-0 flex-1 bg-white"
              />
            )
            : <Loading text={t('proxy.loading')} />}
        </PreviewBody>
      )}
    </Shell>
  );
}
