import type { PreviewMode, PreviewTask } from '@agent-remote-control/protocol/preview';
import { Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { PreviewBridge } from '../../preview/preview-bridge.js';
import { Button } from '../ui/button.js';

import { Notice } from './preview-parts.js';
import { useTunnelPreview } from './use-tunnel-preview.js';


const FRAME_SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-popups';
const RELAY_SANDBOX = 'allow-scripts allow-same-origin';

function newSessionId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * A preview shown through a connection to the host. Two frames of the static preview origin hold it: a hidden one
 * that relays the requests of the service worker for this session, and the visible one, which loads the page. Both talk
 * only to this page, through `PreviewBridge`, which sends their requests over the preview connection.
 */
export function TunnelFrame({ origin, project, task, mode, service, revision, reloadCount = 0, label }: {
  readonly origin: string;
  readonly project: string;
  readonly task?: PreviewTask;
  readonly mode: PreviewMode;
  /** The web service the frame shows. */
  readonly service: string;
  readonly revision: number;
  readonly reloadCount?: number;
  readonly label: string;
}) {
  const { t } = useTranslation('preview');
  const [sessionId] = useState(() => newSessionId());
  const { state, retry } = useTunnelPreview({ project, task }, mode, service, true);
  const [relayReady, setRelayReady] = useState(false);
  const relay = useRef<HTMLIFrameElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (state.kind !== 'ready') {
      return undefined;
    }
    const bridge = new PreviewBridge({
      previewOrigin: origin,
      tunnel: state.tunnel,
      relayWindow: () => relay.current?.contentWindow ?? null,
      frameWindow: () => frame.current?.contentWindow ?? null,
      onRelayReady: () => setRelayReady(true),
    });
    const listener = (event: MessageEvent) => bridge.handle(event);
    window.addEventListener('message', listener);
    return () => {
      window.removeEventListener('message', listener);
      bridge.dispose();
      setRelayReady(false);
    };
  }, [state, origin]);

  if (state.kind === 'direct') {
    return <Notice>{t('notices.direct')}</Notice>;
  }
  if (state.kind === 'failed') {
    return (
      <div className="m-auto flex flex-col items-center gap-3 px-6 text-center text-sm">
        <p role="alert" className="text-destructive">{state.message}</p>
        <Button variant="outline" size="sm" onClick={retry}>{t('actions.retry', { ns: 'common' })}</Button>
      </div>
    );
  }
  if (state.kind === 'connecting') {
    return (
      <div role="status" className="m-auto flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" />
        {t('tunnel.connecting')}
      </div>
    );
  }
  return (
    <>
      <iframe
        ref={relay}
        src={`${origin}/__arc/relay.html?parent=${encodeURIComponent(location.origin)}&session=${encodeURIComponent(sessionId)}`}
        title={t('tunnel.relay')}
        sandbox={RELAY_SANDBOX}
        tabIndex={-1}
        aria-hidden
        className="pointer-events-none absolute size-px border-0 opacity-0"
      />
      {relayReady
        ? (
          <iframe
            key={`${revision}:${reloadCount}`}
            ref={frame}
            src={`${origin}/?__arc_session=${encodeURIComponent(sessionId)}`}
            title={t('frame.previewOf', { label })}
            sandbox={FRAME_SANDBOX}
            className="min-h-0 flex-1 bg-white"
          />
        )
        : (
          <div role="status" className="m-auto flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" />
            {t('tunnel.loading')}
          </div>
        )}
    </>
  );
}
