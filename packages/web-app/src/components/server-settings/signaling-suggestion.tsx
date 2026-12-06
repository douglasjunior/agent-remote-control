import { SUGGESTED_SIGNALING_URL } from '@agent-remote-control/protocol/remote-link';
import { useTranslation } from 'react-i18next';

import { Button } from '../ui/button.js';


/**
 * Offers the project's signaling server while the address is empty. The button only fills the field: the server is
 * chosen when the user saves the address, since whoever runs it serves the page that reads the access token.
 */
export function SignalingSuggestion({ address, disabled, onUse }: {
  readonly address: string;
  readonly disabled?: boolean;
  readonly onUse: (url: string) => void;
}) {
  const { t } = useTranslation('settings');
  if (address.trim() !== '') {
    return null;
  }
  return (
    <div className="flex flex-col items-start gap-1.5">
      <p className="text-xs text-muted-foreground">{t('signalingSuggestion.hint')}</p>
      <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onUse(SUGGESTED_SIGNALING_URL)}>
        {t('signalingSuggestion.use')}
      </Button>
    </div>
  );
}
