import { Check, Copy } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useCopyText } from '../../lib/use-copy-text.js';
import { Button } from '../ui/button.js';


export function CopyLinkButton({ link }: { readonly link: string }) {
  const { t } = useTranslation('access');
  const { status, copy } = useCopyText(link);

  return (
    <>
      <Button variant="outline" size="sm" onClick={copy}>
        {status === 'copied' ? <Check aria-hidden /> : <Copy aria-hidden />}
        {status === 'copied' ? t('actions.copied', { ns: 'common' }) : t('copyLink.copy')}
      </Button>
      {status === 'failed' && <span role="alert" className="text-xs text-destructive">{t('copyLink.failed')}</span>}
    </>
  );
}
