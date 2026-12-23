import type { OfferedPreview } from '@agent-remote-control/protocol/preview';
import { useCallback, useEffect, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';

import type { PreviewTarget } from './preview-view.js';


const NO_CHOICES: Readonly<Record<string, string>> = {};
const NO_PREVIEWS: readonly OfferedPreview[] = [];

/**
 * The preview to ask for: the one `wanted` (picked or focused), unless the server refused it here, and while the
 * project still offers it or before the server said what it offers. `undefined` lets the server open its first.
 */
export function requestedPreview(wanted: string | undefined, refused: string | undefined, offered: readonly OfferedPreview[] | null): string | undefined {
  if (wanted === undefined || wanted === refused) {
    return undefined;
  }
  return offered === null || offered.some(({ name }) => name === wanted) ? wanted : undefined;
}

/**
 * The previews (web services) the project of `target` offers and which of them the panel asks for and shows. A project
 * offers the same ones in its folder, in its task folders and in every mode, so each `preview.state` and
 * `preview.changed` of the project says them (`offered` is `null` until the first). The server keeps the one the person
 * picked (`select`) or an agent showed per conversation and project: the panel asks for the conversation's choices when
 * the connection opens and takes each `preview.choices` of the conversation, which the server sends whenever a choice
 * changes, an agent's `preview_show` included. A `preview.unknownService` refusal stops asking for it until the project
 * offers it again or the person picks it. `service` is what the panel shows: the requested preview, else the first one
 * offered.
 */
export function usePreviewChoice(conversationId: string, target: PreviewTarget | null) {
  const { connection, status } = useConnection();
  const [known, setKnown] = useState<{ readonly conversationId: string; readonly choices: Readonly<Record<string, string>> }>({ conversationId, choices: {} });
  const [offers, setOffers] = useState<Readonly<Record<string, readonly OfferedPreview[]>>>({});
  const [refused, setRefused] = useState<Readonly<Record<string, string>>>({});
  const project = target?.project ?? null;
  const chosen = known.conversationId === conversationId ? known.choices : NO_CHOICES;
  const offered = project === null ? null : offers[project] ?? null;
  const requested = project === null ? undefined : requestedPreview(chosen[project], refused[project], offered);

  useEffect(() => {
    if (status === 'open') {
      connection.send({ type: 'preview.choices', conversationId });
    }
  }, [connection, status, conversationId]);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'preview.choices' && event.conversationId === conversationId) {
      setKnown({ conversationId, choices: event.choices });
    } else if (event.type === 'preview.state' || event.type === 'preview.changed') {
      const { project: name, previews } = event;
      setOffers(current => ({ ...current, [name]: previews }));
      setRefused(current => (previews.some(preview => preview.name === current[name]) ? without(current, name) : current));
    } else if (
      event.type === 'preview.refused' && event.code === 'preview.unknownService' && event.service !== undefined
      && event.service === requested && event.project === project
    ) {
      const { project: name, service: unknown } = event;
      setRefused(current => ({ ...current, [name]: unknown }));
    }
  }), [connection, conversationId, project, requested]);

  const select = useCallback((next: string) => {
    if (project !== null) {
      connection.send({ type: 'preview.choose', conversationId, project, service: next });
      setKnown(current => ({ conversationId, choices: { ...(current.conversationId === conversationId ? current.choices : NO_CHOICES), [project]: next } }));
      setRefused(current => without(current, project));
    }
  }, [connection, conversationId, project]);

  return { previews: offered ?? NO_PREVIEWS, requested, service: requested ?? offered?.[0]?.name ?? null, select };
}

function without(refused: Readonly<Record<string, string>>, project: string): Readonly<Record<string, string>> {
  const { [project]: _removed, ...others } = refused;
  return others;
}
