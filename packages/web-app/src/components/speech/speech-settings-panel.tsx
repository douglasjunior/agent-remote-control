import type { SpeechSetupState } from '@agent-remote-control/protocol/speech';

import { Badge } from '../ui/badge.js';
import { Button } from '../ui/button.js';
import { Progress, ProgressLabel, ProgressValue } from '../ui/progress.js';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select.js';

import { deviceLabel, formatDownloadSize, installSize, isInstallable, percentOf, stepLabel } from './speech-format.js';
import { useSpeech } from './use-speech.js';


/** What to do on a system the speech tools cannot be downloaded for: provide `whisper-cli` and `ffmpeg` on the host. */
function unavailableNote(platform: string): string {
  const install = platform === 'darwin' ? 'run brew install whisper-cpp ffmpeg on the host' : 'install whisper-cli and ffmpeg on the host';
  return `Speech recognition is not offered for this system yet. To use it, ${install}, or set the paths below (STT_WHISPER_BIN and STT_FFMPEG_BIN). Until then voice messages reach the agents as audio files.`;
}

function summary(setup: SpeechSetupState, platform: string): string {
  switch (setup.state) {
    case 'ready':
      return 'Speech recognition is installed on this computer.';
    case 'disabled':
      return 'Speech-to-text is turned off, so voice messages reach the agents as audio files.';
    case 'missing':
      return isInstallable(setup)
        ? `Not installed. ARC downloads it to this computer once (${installSize(setup)}).`
        : unavailableNote(platform);
    case 'installing':
      return `${stepLabel(setup.part, platform)}.`;
    case 'failed':
      return setup.reason;
  }
}

/** The state of speech recognition on the host, with "Install", "Remove" and the model; choosing another model downloads it. */
export function SpeechSettingsPanel() {
  const { speech, install, cancel, remove } = useSpeech();

  if (speech === null) {
    return <p role="status" className="text-sm text-muted-foreground">Checking speech recognition…</p>;
  }
  const { setup, model, models, device, unusableGpu, cuda, platform } = speech;
  const items = models.map(option => ({
    value: option.name,
    label: `${option.name} (${formatDownloadSize(option.bytes)})${option.recommended ? ', recommended' : ''}`,
  }));

  return (
    <section aria-labelledby="speech-setup" className="flex flex-col gap-2">
      <h4 id="speech-setup" className="px-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Speech recognition</h4>
      <div className="flex flex-col gap-4 rounded-xl bg-card px-4 py-4 ring-1 ring-foreground/10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">Status</span>
              <Badge variant={setup.state === 'ready' ? 'secondary' : setup.state === 'failed' ? 'destructive' : 'outline'}>
                {setup.state === 'installing' ? 'Installing' : setup.state === 'missing' ? 'Not installed' : setup.state === 'ready' ? 'Ready' : setup.state === 'failed' ? 'Failed' : 'Off'}
              </Badge>
            </div>
            <p role={setup.state === 'failed' ? 'alert' : undefined} className="text-[13px] leading-snug text-muted-foreground">{summary(setup, platform)}</p>
            {setup.state === 'ready' && device && (
              <p className="text-[13px] leading-snug text-muted-foreground">{`Runs on ${deviceLabel(device)}.`}</p>
            )}
            {unusableGpu !== null && (
              <p className="text-[13px] leading-snug text-muted-foreground">{`${unusableGpu} did not work, so speech recognition runs on the CPU until its driver changes.`}</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {setup.state === 'installing' && <Button variant="outline" onClick={cancel}>Cancel</Button>}
            {(isInstallable(setup) || setup.state === 'failed') && (
              <Button onClick={() => install()}>{setup.state === 'failed' ? 'Try again' : 'Install'}</Button>
            )}
            {setup.state === 'ready' && <Button variant="outline" onClick={remove}>Remove</Button>}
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
            <p className="text-[13px] leading-snug text-muted-foreground">An NVIDIA GPU was found. Its own files make transcription faster.</p>
            <Button variant="outline" onClick={() => install({ cuda: true })}>
              {`Use the NVIDIA GPU (download ${formatDownloadSize(cuda.bytes)})`}
            </Button>
          </div>
        )}
        {(setup.state !== 'missing' || isInstallable(setup)) && (
          <div className="flex flex-col gap-1.5">
            <span id="speech-model-label" className="text-xs font-medium text-muted-foreground">Model</span>
            <Select
              value={model}
              onValueChange={next => typeof next === 'string' && next !== model && install({ model: next })}
              items={items}
              disabled={setup.state === 'installing' || setup.state === 'disabled'}
            >
              <SelectTrigger aria-labelledby="speech-model-label" className="w-full min-w-0">
                <SelectValue placeholder="Choose a model" />
              </SelectTrigger>
              <SelectContent>
                {items.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">A larger model understands more and takes longer. Choosing another model downloads it.</p>
          </div>
        )}
      </div>
    </section>
  );
}
