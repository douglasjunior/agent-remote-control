import type { SpeechSetupState } from '@agent-remote-control/protocol/speech';
import { useTranslation } from 'react-i18next';

import { serverText } from '../../i18n/server-message.js';
import { sectionTexts } from '../settings-hub/settings-sections.js';
import { Button } from '../ui/button.js';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog.js';
import { Progress, ProgressLabel, ProgressValue } from '../ui/progress.js';

import { installSize, isInstallable, percentOf, stepLabel, unavailable } from './speech-format.js';


/**
 * What the microphone says while speech recognition is not ready: it offers the install, follows it, or says why there
 * is none and leads to Settings › Speech. The host runs speech recognition, so it says "this computer" even on a
 * phone. The dialog can be closed while the download goes on.
 */
export function SpeechInstallDialog({ open, setup, platform, onInstall, onCancel, onOpenSettings, onClose }: {
  readonly open: boolean;
  readonly setup: SpeechSetupState | undefined;
  /** `process.platform` of the host. */
  readonly platform: string;
  readonly onInstall: () => void;
  readonly onCancel: () => void;
  readonly onOpenSettings: () => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation('settings');
  return (
    <Dialog open={open} onOpenChange={next => !next && onClose()}>
      <DialogContent>
        {setup && isInstallable(setup) && (
          <>
            <DialogHeader>
              <DialogTitle>{t('speechDialog.title')}</DialogTitle>
              <DialogDescription>
                {t('speechDialog.install', { size: installSize(setup) })}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>{t('speechDialog.notNow')}</Button>
              <Button onClick={onInstall}>{t('speechDialog.installButton')}</Button>
            </DialogFooter>
          </>
        )}
        {setup?.state === 'installing' && (
          <>
            <DialogHeader>
              <DialogTitle>{t('speechDialog.installingTitle')}</DialogTitle>
              <DialogDescription>{t('speechDialog.installingHint')}</DialogDescription>
            </DialogHeader>
            <Progress value={percentOf(setup.progress)}>
              <ProgressLabel>{stepLabel(setup.part, platform)}</ProgressLabel>
              <ProgressValue />
            </Progress>
            <DialogFooter>
              <Button variant="outline" onClick={onCancel}>{t('actions.cancel', { ns: 'common' })}</Button>
            </DialogFooter>
          </>
        )}
        {setup?.state === 'failed' && (
          <>
            <DialogHeader>
              <DialogTitle>{t('speechDialog.failedTitle')}</DialogTitle>
              <DialogDescription role="alert">{serverText(setup.reason, setup)}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>{t('speechDialog.notNow')}</Button>
              <Button onClick={onInstall}>{t('actions.retry', { ns: 'common' })}</Button>
            </DialogFooter>
          </>
        )}
        {setup && unavailable(setup) && (
          <>
            <DialogHeader>
              <DialogTitle>{t('speechDialog.unavailableTitle')}</DialogTitle>
              <DialogDescription>
                {t(setup.state === 'disabled' ? 'speechDialog.disabled' : 'speechDialog.notOffered', { place: `${t('hub.title')} › ${sectionTexts('speech').label}` })}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>{t('speechDialog.notNow')}</Button>
              <Button onClick={onOpenSettings}>{t('speechDialog.openSettings')}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
