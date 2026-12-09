import { useTranslation } from 'react-i18next';

import type { MicrophoneBlocked, MicrophonePlace } from '../../host/app-host.js';
import { Button } from '../ui/button.js';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog.js';


/** Says the microphone of this device is blocked and how to allow it where it is blocked, opening that place when it can. */
export function MicrophoneBlockedDialog({ blocked, onClose }: {
  readonly blocked: MicrophoneBlocked | null;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation('composer');
  const steps: Record<MicrophonePlace, string> = {
    macos: t('microphoneBlocked.macos'),
    windows: t('microphoneBlocked.windows'),
    browser: t('microphoneBlocked.browser'),
    system: t('microphoneBlocked.system'),
  };
  const openSettings = blocked?.openSettings;
  return (
    <Dialog open={blocked !== null} onOpenChange={next => !next && onClose()}>
      <DialogContent>
        {blocked && (
          <>
            <DialogHeader>
              <DialogTitle>{t('microphoneBlocked.title')}</DialogTitle>
              <DialogDescription>{steps[blocked.place]}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>{t('actions.close', { ns: 'common' })}</Button>
              {openSettings && (
                <Button
                  onClick={() => {
                    openSettings();
                    onClose();
                  }}
                >
                  {t('microphoneBlocked.openSettings')}
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
