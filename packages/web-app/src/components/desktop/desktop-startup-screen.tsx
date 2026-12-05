import type { DesktopStartupAction, DesktopStartupState } from '@agent-remote-control/protocol/desktop-api';
import { LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';

import { ArcLogo } from '../arc-logo.js';
import { Button } from '../ui/button.js';


export type StartupScreenState = Exclude<DesktopStartupState, { kind: 'ready' }>;

type OnAction = (action: DesktopStartupAction) => void;

/** The screens before the web app in the desktop app: waiting for the server, the folder question and the failures. */
export function DesktopStartupScreen({ state, connecting, onAction }: {
  readonly state: StartupScreenState;
  /** The server runs and the page is signing in to it. */
  readonly connecting: boolean;
  readonly onAction: OnAction;
}) {
  return (
    <main className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-background p-6 text-foreground">
      <div className="flex w-full max-w-md flex-col items-center gap-6 text-center">
        <ArcLogo className="size-16 rounded-2xl shadow-sm" />
        {state.kind === 'starting' && <Starting step={state.note ?? (connecting ? 'Connecting…' : 'Starting the server…')} />}
        {state.kind === 'choose-folder' && <ChooseFolder state={state} onAction={onAction} />}
        {state.kind === 'missing-folder' && <MissingFolder folder={state.folder} onAction={onAction} />}
        {state.kind === 'error' && <StartError lines={state.lines} onAction={onAction} />}
      </div>
    </main>
  );
}

function Starting({ step }: { readonly step: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-3">
      <h1 className="text-xl font-semibold">Starting ARC</h1>
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
        {step}
      </p>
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
  return (
    <>
      <Heading title="Where should ARC keep your projects?">
        Every project you create lives in its own folder here. You can change the folder later from the tray menu.
      </Heading>
      <div className="flex w-full flex-col gap-3">
        <Path value={state.suggested} />
        {state.message && <p role="alert" className="text-left text-sm text-destructive">{state.message}</p>}
      </div>
      <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
        <Button autoFocus onClick={() => onAction('use-suggested')}>Use this folder</Button>
        <Button variant="outline" onClick={() => onAction('choose-folder')}>Choose another folder…</Button>
      </div>
    </>
  );
}

function RecoveryActions({ onAction }: { readonly onAction: OnAction }) {
  return (
    <div className="flex w-full flex-wrap justify-center gap-2">
      <Button autoFocus onClick={() => onAction('try-again')}>Try again</Button>
      <Button variant="outline" onClick={() => onAction('choose-folder')}>Choose another folder…</Button>
      <Button variant="outline" onClick={() => onAction('open-logs')}>Open the log folder</Button>
      <Button variant="ghost" onClick={() => onAction('quit')}>Quit</Button>
    </div>
  );
}

function MissingFolder({ folder, onAction }: { readonly folder: string; readonly onAction: OnAction }) {
  return (
    <>
      <Heading title="Your projects folder is missing">
        ARC keeps your projects in this folder, which cannot be found. If it is on a drive or a network share, reconnect it and try again.
      </Heading>
      <Path value={folder} />
      <RecoveryActions onAction={onAction} />
    </>
  );
}

function StartError({ lines, onAction }: { readonly lines: readonly string[]; readonly onAction: OnAction }) {
  return (
    <>
      <Heading title="ARC could not start">
        The server stopped several times in a row. The last lines of its output may say why.
      </Heading>
      {lines.length > 0 && (
        <pre
          tabIndex={0}
          aria-label="Server output"
          className="max-h-48 w-full overflow-auto rounded-md bg-muted p-3 text-left font-mono text-xs whitespace-pre-wrap text-foreground"
        >
          {lines.join('\n')}
        </pre>
      )}
      <RecoveryActions onAction={onAction} />
    </>
  );
}
