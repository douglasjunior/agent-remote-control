import type { SpeechSetupState } from '@agent-remote-control/protocol/speech';

import { Button } from '../ui/button.js';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog.js';
import { Progress, ProgressLabel, ProgressValue } from '../ui/progress.js';

import { installSize, isInstallable, percentOf, stepLabel } from './speech-format.js';


/**
 * What the microphone asks before the first recording. The host downloads speech recognition, so it says "this
 * computer" even on a phone. The dialog can be closed while the download goes on, and "Not now" records anyway.
 */
export function SpeechInstallDialog({ open, setup, platform, onInstall, onCancel, onNotNow, onClose }: {
  readonly open: boolean;
  readonly setup: SpeechSetupState | undefined;
  /** `process.platform` of the host. */
  readonly platform: string;
  readonly onInstall: () => void;
  readonly onCancel: () => void;
  readonly onNotNow: () => void;
  readonly onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={next => !next && onClose()}>
      <DialogContent>
        {setup && isInstallable(setup) && (
          <>
            <DialogHeader>
              <DialogTitle>Speech recognition</DialogTitle>
              <DialogDescription>
                {`To understand your voice, ARC downloads speech recognition to this computer once (${installSize(setup)}). Install now?`}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={onNotNow}>Not now</Button>
              <Button onClick={onInstall}>Install</Button>
            </DialogFooter>
          </>
        )}
        {setup?.state === 'installing' && (
          <>
            <DialogHeader>
              <DialogTitle>Installing speech recognition</DialogTitle>
              <DialogDescription>You can close this and keep working. The download goes on.</DialogDescription>
            </DialogHeader>
            <Progress value={percentOf(setup.progress)}>
              <ProgressLabel>{stepLabel(setup.part, platform)}</ProgressLabel>
              <ProgressValue />
            </Progress>
            <DialogFooter>
              <Button variant="outline" onClick={onCancel}>Cancel</Button>
            </DialogFooter>
          </>
        )}
        {setup?.state === 'failed' && (
          <>
            <DialogHeader>
              <DialogTitle>Speech recognition did not install</DialogTitle>
              <DialogDescription role="alert">{setup.reason}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={onNotNow}>Not now</Button>
              <Button onClick={onInstall}>Try again</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
