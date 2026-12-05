import { Check, LoaderCircle, TriangleAlert } from 'lucide-react';

import { Button } from '../ui/button.js';

import { useRequirements } from './use-requirements.js';


/** What the server needs from its machine, in plain words; on macOS the missing tools can be installed from here. */
export function RequirementsStep() {
  const { report, install, startInstall, checkAgain } = useRequirements(true);

  if (report === null) {
    return <p role="status" className="text-sm text-muted-foreground">Checking this computer…</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="rounded-xl bg-card ring-1 ring-foreground/10">
        <li className="flex items-start gap-3 px-4 py-3">
          {report.git.ok
            ? <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            : <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />}
          <div className="flex flex-col gap-0.5 text-sm">
            <span className="font-medium">Git</span>
            <span className="text-muted-foreground">
              {report.git.ok
                ? 'Installed. The agents use it to keep each task in its own folder.'
                : `Missing. The agents use it to keep each task in its own folder. ${report.git.hint ?? ''}`.trim()}
            </span>
          </div>
        </li>
      </ul>
      {install.kind === 'started' && (
        <p role="status" className="text-sm text-muted-foreground">
          Finish the installer window that opened on this computer, then choose Check again.
        </p>
      )}
      {install.kind === 'failed' && <p role="alert" className="text-sm text-destructive">{install.error}</p>}
      <div className="flex flex-wrap gap-2">
        {report.installable.includes('xcode-clt') && (
          <Button type="button" disabled={install.kind === 'starting'} onClick={() => startInstall('xcode-clt')}>
            {install.kind === 'starting' && <LoaderCircle className="motion-safe:animate-spin" aria-hidden />}
            Install the Command Line Tools
          </Button>
        )}
        <Button type="button" variant="outline" onClick={checkAgain}>Check again</Button>
      </div>
    </div>
  );
}
