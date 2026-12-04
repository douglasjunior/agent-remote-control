import { useEffect, useState } from 'react';


export type PreviewOriginState =
  | { readonly status: 'loading' }
  /** `origin` is the dedicated static preview origin; `null` when the server has none configured. */
  | { readonly status: 'ready'; readonly origin: string | null }
  | { readonly status: 'failed' };

/** Asks the server that serves this page which origin shows previews, once, while `active`. */
export function usePreviewOrigin(active: boolean): PreviewOriginState {
  const [state, setState] = useState<PreviewOriginState>({ status: 'loading' });

  useEffect(() => {
    if (!active) {
      return undefined;
    }
    let cancelled = false;
    fetch('/preview-config')
      .then(response => (response.ok ? response.json() as Promise<{ origin: string | null }> : Promise.reject(new Error(String(response.status)))))
      .then(config => !cancelled && setState({ status: 'ready', origin: typeof config.origin === 'string' ? config.origin : null }))
      .catch(() => !cancelled && setState({ status: 'failed' }));
    return () => {
      cancelled = true;
    };
  }, [active]);

  return state;
}
