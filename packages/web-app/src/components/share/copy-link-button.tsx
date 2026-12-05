import { Check, Copy } from 'lucide-react';

import { useCopyText } from '../../lib/use-copy-text.js';
import { Button } from '../ui/button.js';


export function CopyLinkButton({ link }: { readonly link: string }) {
  const { status, copy } = useCopyText(link);

  return (
    <>
      <Button variant="outline" size="sm" onClick={copy}>
        {status === 'copied' ? <Check aria-hidden /> : <Copy aria-hidden />}
        {status === 'copied' ? 'Copied' : 'Copy link'}
      </Button>
      {status === 'failed' && <span role="alert" className="text-xs text-destructive">Could not copy. Select the link and copy it by hand.</span>}
    </>
  );
}
