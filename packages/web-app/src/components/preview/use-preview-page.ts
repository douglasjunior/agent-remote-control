import { PREVIEW_PAGE_BACK_MESSAGE, previewPageReportSchema } from '@agent-remote-control/protocol/preview';
import { type RefObject, useEffect, useRef, useState } from 'react';

import { pageAddress } from '../../preview/preview-address.js';


const START = { path: '/', canGoBack: false };

type ShownPage = { readonly preview: string | null; readonly path: string; readonly canGoBack: boolean };

export type PreviewPage = {
  /** The iframe that shows the page. */
  readonly frame: RefObject<HTMLIFrameElement | null>;
  /** The address of the page, from its path on. */
  readonly path: string;
  readonly canGoBack: boolean;
  /** Changes whenever the frame must load `path` again. */
  readonly loads: number;
  readonly goTo: (path: string) => void;
  readonly reload: () => void;
  readonly back: () => void;
};

/**
 * The page the frame of a preview shows. It is of another origin, so the script the host puts in it reports its address,
 * and going back is asked of it. `preview` identifies the preview: another one starts at `/`, while the same one keeps
 * its address when its frame loads again, also after a moment with none (`null`). A message counts only from the frame and from `origin`.
 */
export function usePreviewPage(preview: string | null, origin: string | null): PreviewPage {
  const frame = useRef<HTMLIFrameElement>(null);
  const [loads, setLoads] = useState(0);
  const [shown, setShown] = useState<ShownPage>({ preview, ...START });
  if (preview !== null && shown.preview !== preview) {
    setShown({ preview, ...START });
  }
  const { path, canGoBack } = preview === null ? START : shown;

  useEffect(() => {
    const listener = (event: MessageEvent) => {
      if (event.source === null || event.source !== frame.current?.contentWindow || event.origin !== origin) {
        return;
      }
      const report = previewPageReportSchema.safeParse(event.data);
      if (report.success) {
        setShown({ preview, path: pageAddress(report.data.path), canGoBack: report.data.canGoBack });
      }
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, [preview, origin]);

  const goTo = (next: string) => {
    setShown({ preview, path: next, canGoBack: false });
    setLoads(count => count + 1);
  };
  return {
    frame,
    path,
    canGoBack,
    loads,
    goTo,
    reload: () => goTo(path),
    back: () => origin !== null && frame.current?.contentWindow?.postMessage(PREVIEW_PAGE_BACK_MESSAGE, origin),
  };
}
