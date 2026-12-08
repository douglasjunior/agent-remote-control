import { ArrowLeftRight, Cable, type LucideIcon, Waypoints } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { ConnectionStatus, ConnectionTransport } from '../connection/server-connection.js';
import { useHost } from '../host/host-context.js';

import { badgeVariants } from './ui/badge.js';
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from './ui/popover.js';


const ICONS: Record<ConnectionTransport, LucideIcon> = {
  websocket: Cable,
  webrtc: ArrowLeftRight,
  turn: Waypoints,
};

/**
 * The connection status, with an icon of the transport whose popover, open on hover, explains it; below `sm` only the
 * icon and the color show it. In the hosted web app the popover links to the computers this browser opened.
 */
export function ConnectionBadge({ status, transport }: {
  readonly status: ConnectionStatus;
  readonly transport: ConnectionTransport;
}) {
  const { t } = useTranslation();
  const host = useHost();
  const Icon = ICONS[transport];
  const labels: Record<ConnectionStatus, string> = {
    starting: t('connectionBadge.status.starting'),
    connecting: t('connectionBadge.status.connecting'),
    open: t('connectionBadge.status.open'),
    unauthorized: t('connectionBadge.status.unauthorized'),
    closed: t('connectionBadge.status.closed'),
    incompatible: t('connectionBadge.status.incompatible'),
    untrusted: t('connectionBadge.status.untrusted'),
  };
  const transports: Record<ConnectionTransport, { readonly title: string; readonly description: string }> = {
    websocket: {
      title: t('connectionBadge.transport.websocket.title'),
      description: host.kind === 'desktop' ? t('connectionBadge.transport.websocket.descriptionDesktop') : t('connectionBadge.transport.websocket.description'),
    },
    webrtc: { title: t('connectionBadge.transport.webrtc.title'), description: t('connectionBadge.transport.webrtc.description') },
    turn: { title: t('connectionBadge.transport.turn.title'), description: t('connectionBadge.transport.turn.description') },
  };
  const notes: Partial<Record<ConnectionStatus, string>> = {
    incompatible: t('connectionBadge.note.incompatible'),
    untrusted: t('connectionBadge.note.untrusted'),
  };
  const { title, description } = transports[transport];
  const note = notes[status];
  const variant = status === 'open' ? 'default' : status === 'connecting' || status === 'starting' ? 'secondary' : 'destructive';

  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={150}
        render={<button type="button" aria-label={t('connectionBadge.label', { status: labels[status], transport: title })} className={badgeVariants({ variant })} />}
      >
        <Icon data-icon="inline-start" aria-hidden />
        <span className="hidden sm:inline">{labels[status]}</span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80">
        <PopoverHeader>
          <PopoverTitle>{title}</PopoverTitle>
          <PopoverDescription>{description}</PopoverDescription>
        </PopoverHeader>
        {note && <p className="text-sm text-destructive">{note}</p>}
        {host.kind === 'hosted' && (
          <a href="/" className="text-sm font-medium underline underline-offset-4">{t('connectionBadge.allComputers')}</a>
        )}
      </PopoverContent>
    </Popover>
  );
}
