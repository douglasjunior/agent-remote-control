import type { PreviewTask } from '@agent-remote-control/protocol/preview';
import { ExternalLink, Loader2, RotateCw, Square } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';
import { IconButton } from '../icon-button.js';
import { buttonVariants } from '../ui/button.js';

import { CommandForm, FailureAlert, Notice, NoticePanel, Shell, TargetSelect } from './preview-parts.js';
import { usePreview } from './use-preview.js';
import { useTargetChoices, type PreviewTaskOption } from './use-target-choices.js';


type IssuedTicket = {
  readonly project: string;
  readonly task?: PreviewTask;
  readonly port: number;
  readonly ticket: string;
  readonly frame: number;
};

export const MIXED_CONTENT_NOTICE = 'Preview over this connection needs the page to be opened over http, or a direct remote connection.';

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
};

/**
 * The dev server of a project or of a task folder, loaded through the host's authenticated proxy. A page served over
 * https cannot frame the plain-HTTP proxy (mixed content), so it gets a notice instead.
 */
export function ProxyPreview(props: ProxyPreviewProps) {
  return location.protocol === 'https:'
    ? <NoticePanel id={props.id}>{MIXED_CONTENT_NOTICE}</NoticePanel>
    : <ProxyFrame {...props} />;
}

function ProxyFrame({ id, conversationId, projects, tasks, defaultProject }: ProxyPreviewProps) {
  const host = location.hostname;
  const { connection, status: connectionStatus } = useConnection();
  const [frame, setFrame] = useState(0);
  const [ticket, setTicket] = useState<IssuedTicket | null>(null);
  const { choices, choice, select } = useTargetChoices(conversationId, projects, tasks, defaultProject);
  const { view, refusal, start, stop } = usePreview(choice?.target ?? null, 'dev', true);
  const status = view?.status ?? 'stopped';
  const live = status === 'starting' || status === 'running';
  const proxyPort = status === 'running' ? view?.proxyPort : undefined;
  const targetProject = choice?.target.project;
  const targetConversationId = choice?.target.task?.conversationId;
  const targetTaskId = choice?.target.task?.taskId;

  useEffect(() => {
    if (connectionStatus !== 'open' || targetProject === undefined || proxyPort === undefined) {
      return undefined;
    }
    const targetTask = targetConversationId !== undefined && targetTaskId !== undefined
      ? { conversationId: targetConversationId, taskId: targetTaskId }
      : undefined;
    const unsubscribe = connection.onEvent((event) => {
      if (event.type === 'preview.ticket' && event.project === targetProject && sameTask(event.task, targetTask) && event.port === proxyPort) {
        setTicket({ project: event.project, task: event.task, port: event.port, ticket: event.ticket, frame });
      }
    });
    connection.send({ type: 'preview.ticket', project: targetProject, ...(targetTask !== undefined && { task: targetTask }), host });
    return unsubscribe;
  }, [connection, connectionStatus, host, targetProject, targetConversationId, targetTaskId, proxyPort, frame]);

  const activeTicket = targetProject !== undefined && proxyPort !== undefined && ticket !== null
    && ticket.port === proxyPort && ticket.frame === frame && ticket.project === targetProject
    && ticket.task?.conversationId === targetConversationId && ticket.task?.taskId === targetTaskId
    ? ticket
    : null;
  const baseUrl = proxyPort !== undefined ? proxyOrigin(host, proxyPort) : undefined;
  const frameUrl = activeTicket !== null ? `${proxyOrigin(host, activeTicket.port)}/?__arc_ticket=${encodeURIComponent(activeTicket.ticket)}` : undefined;

  return (
    <Shell id={id}>
      <div className="flex min-h-[52px] items-center gap-2 border-b px-3 py-2">
        <h2 className="font-heading text-sm font-semibold">Preview</h2>
        <TargetSelect choices={choices} choice={choice} onChange={select} />
        <div className="ml-auto flex items-center gap-1">
          {baseUrl !== undefined && (
            <>
              <IconButton variant="ghost" size="icon-sm" label="Reload preview" onClick={() => setFrame(current => current + 1)}>
                <RotateCw />
              </IconButton>
              <a
                href={`${baseUrl}/`}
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
      {choice !== null && status === 'running' && proxyPort !== undefined && (
        frameUrl !== undefined
          ? (
            <iframe
              key={`${activeTicket!.port}:${activeTicket!.ticket}:${frame}`}
              src={frameUrl}
              title={`Preview of ${choice.label}`}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              className="min-h-0 flex-1 bg-white"
            />
          )
          : (
            <div role="status" className="m-auto flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" />
              Loading preview…
            </div>
          )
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
