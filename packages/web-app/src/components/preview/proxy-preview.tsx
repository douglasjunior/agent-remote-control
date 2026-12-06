import type { PreviewTask } from '@agent-remote-control/protocol/preview';
import { ExternalLink, RotateCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useConnection } from '../../connection/connection-context.js';
import { serverHostname } from '../../lib/desktop-app.js';
import { isCrossSite } from '../../lib/site.js';
import { IconButton } from '../icon-button.js';
import { buttonVariants } from '../ui/button.js';

import { Loading, Notice, NoticePanel, PreviewBody, Shell, TargetSelect } from './preview-parts.js';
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

function sameTask(left?: PreviewTask, right?: PreviewTask): boolean {
  return left?.conversationId === right?.conversationId && left?.taskId === right?.taskId;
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
  const crossSite = isCrossSite(`${location.protocol}//${location.hostname}`, proxyOrigin(host, 0));
  const { connection, status: connectionStatus } = useConnection();
  const [frame, setFrame] = useState(0);
  const [ticket, setTicket] = useState<IssuedTicket | null>(null);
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
    const unsubscribe = connection.onEvent((event) => {
      if (event.type === 'preview.ticket' && event.project === targetProject && sameTask(event.task, targetTask) && event.port === proxyPort) {
        setTicket({ project: event.project, task: event.task, port: event.port, ticket: event.ticket, frame: frameKey });
      }
    });
    connection.send({ type: 'preview.ticket', project: targetProject, ...(targetTask !== undefined && { task: targetTask }), host, crossSite });
    return unsubscribe;
  }, [active, activeTicket, connection, connectionStatus, host, crossSite, targetProject, targetConversationId, targetTaskId, proxyPort, frameKey]);
  const baseUrl = proxyPort !== undefined ? proxyOrigin(host, proxyPort) : undefined;
  const frameUrl = activeTicket !== null ? `${proxyOrigin(host, activeTicket.port)}/?__arc_ticket=${encodeURIComponent(activeTicket.ticket)}` : undefined;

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
              <a
                href={`${baseUrl}/`}
                target="_blank"
                rel="noreferrer"
                aria-label={t('proxy.openInNewTab')}
                title={t('proxy.openInNewTab')}
                className={buttonVariants({ variant: 'ghost', size: 'icon' })}
              >
                <ExternalLink aria-hidden />
              </a>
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
