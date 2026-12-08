import type { DesktopStartupAction, DesktopStartupState } from '@agent-remote-control/protocol/desktop-api';
import { LoaderCircle } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ArcLogo } from '../arc-logo.js';
import { Button } from '../ui/button.js';


export type StartupScreenState = Exclude<DesktopStartupState, { kind: 'ready' }>;

/** How long the server may take before the screen says why: the first start after an install can wait on the antivirus scanning the server's files. */
export const SLOW_START_MS = 15_000;

type OnAction = (action: DesktopStartupAction) => void;

/** The screens before the web app in the desktop app: waiting for the server, the folder question and the failures. */
export function DesktopStartupScreen({ state, connecting, onAction }: {
  readonly state: StartupScreenState;
  /** The server runs and the page is signing in to it. */
  readonly connecting: boolean;
  readonly onAction: OnAction;
}) {
  const { t } = useTranslation('access');
  const notes = { restarting: t('startup.notes.restarting'), stopped: t('startup.notes.stopped') };
  return (
    <main className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-background p-6 text-foreground">
      <div className="flex w-full max-w-md flex-col items-center gap-6 text-center">
        <ArcLogo className="size-16 rounded-2xl shadow-sm" />
        {state.kind === 'starting' && <Starting step={state.note ? notes[state.note] : connecting ? t('startup.connecting') : t('startup.startingServer')} />}
        {state.kind === 'choose-folder' && <ChooseFolder state={state} onAction={onAction} />}
        {state.kind === 'missing-folder' && <MissingFolder folder={state.folder} onAction={onAction} />}
        {state.kind === 'error' && <StartError lines={state.lines} onAction={onAction} />}
      </div>
    </main>
  );
}

function Starting({ step }: { readonly step: string }) {
  const { t } = useTranslation('access');
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_START_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div role="status" className="flex flex-col items-center gap-3">
      <h1 className="text-xl font-semibold">{t('startup.startingTitle')}</h1>
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
        {step}
      </p>
      {slow && <p className="text-sm text-muted-foreground">{t('startup.slowStart')}</p>}
    </div>
  );
}

function Heading({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="text-sm text-muted-foreground">{children}</p>
    </div>
  );
}

function Path({ value }: { readonly value: string }) {
  return <code className="block w-full break-all rounded-md bg-muted px-3 py-2 text-left font-mono text-xs text-foreground">{value}</code>;
}

function ChooseFolder({ state, onAction }: {
  readonly state: Extract<StartupScreenState, { kind: 'choose-folder' }>;
  readonly onAction: OnAction;
}) {
  const { t } = useTranslation('access');
  const problems = {
    notAbsolute: t('startup.folderProblems.notAbsolute'),
    systemFolder: t('startup.folderProblems.systemFolder'),
    insideApp: t('startup.folderProblems.insideApp'),
    notWritable: t('startup.folderProblems.notWritable'),
  };
  return (
    <>
      <Heading title={t('startup.chooseFolder.title')}>
        {t('startup.chooseFolder.body')}
      </Heading>
      <div className="flex w-full flex-col gap-3">
        <Path value={state.suggested} />
        {state.problem && <p role="alert" className="text-left text-sm text-destructive">{problems[state.problem]}</p>}
      </div>
      <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
        <Button autoFocus onClick={() => onAction('use-suggested')}>{t('startup.chooseFolder.useSuggested')}</Button>
        <Button variant="outline" onClick={() => onAction('choose-folder')}>{t('startup.chooseAnotherFolder')}</Button>
      </div>
    </>
  );
}

function RecoveryActions({ onAction }: { readonly onAction: OnAction }) {
  const { t } = useTranslation('access');
  return (
    <div className="flex w-full flex-wrap justify-center gap-2">
      <Button autoFocus onClick={() => onAction('try-again')}>{t('actions.retry', { ns: 'common' })}</Button>
      <Button variant="outline" onClick={() => onAction('choose-folder')}>{t('startup.chooseAnotherFolder')}</Button>
      <Button variant="outline" onClick={() => onAction('open-logs')}>{t('startup.openLogs')}</Button>
      <Button variant="ghost" onClick={() => onAction('quit')}>{t('startup.quit')}</Button>
    </div>
  );
}

function MissingFolder({ folder, onAction }: { readonly folder: string; readonly onAction: OnAction }) {
  const { t } = useTranslation('access');
  return (
    <>
      <Heading title={t('startup.missingFolder.title')}>
        {t('startup.missingFolder.body')}
      </Heading>
      <Path value={folder} />
      <RecoveryActions onAction={onAction} />
    </>
  );
}

function StartError({ lines, onAction }: { readonly lines: readonly string[]; readonly onAction: OnAction }) {
  const { t } = useTranslation('access');
  return (
    <>
      <Heading title={t('startup.error.title')}>
        {t('startup.error.body')}
      </Heading>
      {lines.length > 0 && (
        <pre
          tabIndex={0}
          aria-label={t('startup.error.output')}
          className="max-h-48 w-full overflow-auto rounded-md bg-muted p-3 text-left font-mono text-xs whitespace-pre-wrap text-foreground"
        >
          {lines.join('\n')}
        </pre>
      )}
      <RecoveryActions onAction={onAction} />
    </>
  );
}
