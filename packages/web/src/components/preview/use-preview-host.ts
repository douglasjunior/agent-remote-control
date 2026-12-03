import { useEffect, useState } from 'react';


export type PreviewHostState =
  | { readonly status: 'loading' }
  /** `host` is the domain whose subdomains show previews; `null` when the server serves none. */
  | { readonly status: 'ready'; readonly host: string | null }
  | { readonly status: 'failed' };

/** Asks the server that serves this page which domain shows previews, once, while `active`. */
export function usePreviewHost(active: boolean): PreviewHostState {
  const [state, setState] = useState<PreviewHostState>({ status: 'loading' });

  useEffect(() => {
    if (!active) {
      return undefined;
    }
    let cancelled = false;
    fetch('/preview-config')
      .then(response => (response.ok ? response.json() as Promise<{ host: string | null }> : Promise.reject(new Error(String(response.status)))))
      .then(config => !cancelled && setState({ status: 'ready', host: typeof config.host === 'string' ? config.host : null }))
      .catch(() => !cancelled && setState({ status: 'failed' }));
    return () => {
      cancelled = true;
    };
  }, [active]);

  return state;
}
