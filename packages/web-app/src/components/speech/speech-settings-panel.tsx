import type { SpeechSetupState } from '@agent-remote-control/protocol/speech';
import { useTranslation } from 'react-i18next';

import { i18n } from '../../i18n/i18n.js';
import { serverText } from '../../i18n/server-message.js';
import { Badge } from '../ui/badge.js';
import { Button } from '../ui/button.js';
import { Progress, ProgressLabel, ProgressValue } from '../ui/progress.js';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.js';

import { deviceLabel, formatDownloadSize, installSize, isInstallable, percentOf, stepLabel } from './speech-format.js';
import { useSpeech } from './use-speech.js';


/** What to do on a system the speech tools cannot be downloaded for: provide `whisper-cli` and `ffmpeg` on the host. */
function unavailableNote(platform: string): string {
  return platform === 'darwin'
    ? i18n.t('speech.unavailableMac', { ns: 'settings' })
    : i18n.t('speech.unavailable', { ns: 'settings' });
}

function summary(setup: SpeechSetupState, platform: string): string {
  switch (setup.state) {
    case 'ready':
      return i18n.t('speech.summaryReady', { ns: 'settings' });
    case 'disabled':
      return i18n.t('speech.summaryDisabled', { ns: 'settings' });
    case 'missing':
      return isInstallable(setup)
        ? i18n.t('speech.summaryMissing', { ns: 'settings', size: installSize(setup) })
        : unavailableNote(platform);
    case 'installing':
      return `${stepLabel(setup.part, platform)}.`;
    case 'failed':
      return serverText(setup.reason, setup);
  }
}

/** The state of speech recognition on the host, with "Install", "Remove" and the model; choosing another model downloads it. */
export function SpeechSettingsPanel() {
  const { t } = useTranslation('settings');
  const { speech, install, cancel, remove } = useSpeech();

  if (speech === null) {
    return <p role="status" className="text-sm text-muted-foreground">{t('speech.checking')}</p>;
  }
  const { setup, model, models, device, unusableGpu, cuda, platform } = speech;
  const items = models.map(option => ({
    value: option.name,
    label: option.recommended
      ? t('speech.modelRecommended', { name: option.name, size: formatDownloadSize(option.bytes) })
      : t('speech.modelOption', { name: option.name, size: formatDownloadSize(option.bytes) }),
  }));

  return (
    <section aria-labelledby="speech-setup" className="flex flex-col gap-2">
      <h4 id="speech-setup" className="px-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{t('speech.title')}</h4>
      <div className="flex flex-col gap-4 rounded-xl bg-card px-4 py-4 ring-1 ring-foreground/10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">{t('speech.status')}</span>
              <Badge variant={setup.state === 'ready' ? 'secondary' : setup.state === 'failed' ? 'destructive' : 'outline'}>
                {setup.state === 'installing' ? t('speech.badge.installing') : setup.state === 'missing' ? t('speech.badge.missing') : setup.state === 'ready' ? t('speech.badge.ready') : setup.state === 'failed' ? t('speech.badge.failed') : t('speech.badge.off')}
              </Badge>
            </div>
            <p role={setup.state === 'failed' ? 'alert' : undefined} className="text-[13px] leading-snug text-muted-foreground">{summary(setup, platform)}</p>
            {setup.state === 'ready' && device && (
              <p className="text-[13px] leading-snug text-muted-foreground">{t('speech.runsOn', { device: deviceLabel(device) })}</p>
            )}
            {unusableGpu !== null && (
              <p className="text-[13px] leading-snug text-muted-foreground">{t('speech.gpuUnusable', { gpu: unusableGpu })}</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {setup.state === 'installing' && <Button variant="outline" onClick={cancel}>{t('actions.cancel', { ns: 'common' })}</Button>}
            {(isInstallable(setup) || setup.state === 'failed') && (
              <Button onClick={() => install()}>{setup.state === 'failed' ? t('actions.retry', { ns: 'common' }) : t('speech.install')}</Button>
            )}
            {setup.state === 'ready' && <Button variant="outline" onClick={remove}>{t('actions.remove', { ns: 'common' })}</Button>}
          </div>
        </div>
        {setup.state === 'installing' && (
          <Progress value={percentOf(setup.progress)}>
            <ProgressLabel>{stepLabel(setup.part, platform)}</ProgressLabel>
            <ProgressValue />
          </Progress>
        )}
        {cuda.state === 'offered' && setup.state === 'ready' && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px] leading-snug text-muted-foreground">{t('speech.cudaFound')}</p>
            <Button variant="outline" onClick={() => install({ cuda: true })}>
              {t('speech.useCuda', { size: formatDownloadSize(cuda.bytes) })}
            </Button>
          </div>
        )}
        {(setup.state !== 'missing' || isInstallable(setup)) && (
          <div className="flex flex-col gap-1.5">
            <span id="speech-model-label" className="text-xs font-medium text-muted-foreground">{t('speech.model')}</span>
            <Select
              value={model}
              onValueChange={next => typeof next === 'string' && next !== model && install({ model: next })}
              items={items}
              disabled={setup.state === 'installing' || setup.state === 'disabled'}
            >
              <SelectTrigger aria-labelledby="speech-model-label" className="w-full min-w-0">
                <SelectValue placeholder={t('speech.chooseModel')} />
              </SelectTrigger>
              <SelectContent>
                {items.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t('speech.modelHint')}</p>
          </div>
        )}
      </div>
    </section>
  );
}
