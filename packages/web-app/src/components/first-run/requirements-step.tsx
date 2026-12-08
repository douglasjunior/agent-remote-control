import { Check, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useHost } from '../../host/host-context.js';
import { serverText } from '../../i18n/server-message.js';
import { Button } from '../ui/button.js';

import { useRequirements } from './use-requirements.js';


/**
 * What the server needs from its machine, in plain words. On macOS the missing tools can be installed from a page on
 * that machine; the server offers the install to no other device, since the installer opens its window there.
 */
export function RequirementsStep() {
  const { t } = useTranslation('access');
  const { onServerMachine } = useHost();
  const { report, install, startInstall, checkAgain } = useRequirements(true);

  if (report === null) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {onServerMachine ? t('firstRun.requirementsStep.checking') : t('firstRun.requirementsStep.checkingElsewhere')}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="rounded-xl bg-card ring-1 ring-foreground/10">
        <li className="flex items-start gap-3 px-4 py-3">
          {report.git.ok
            ? <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            : <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />}
          <div className="flex flex-col gap-0.5 text-sm">
            <span className="font-medium">{t('firstRun.requirementsStep.git')}</span>
            <span className="text-muted-foreground">
              {report.git.ok
                ? t('firstRun.requirementsStep.gitInstalled')
                : `${t('firstRun.requirementsStep.gitMissing')} ${report.git.hint === undefined ? '' : serverText(report.git.hint, report.git)}`.trim()}
            </span>
          </div>
        </li>
      </ul>
      {install.kind === 'started' && (
        <p role="status" className="text-sm text-muted-foreground">
          {t('firstRun.requirementsStep.finishInstaller')}
        </p>
      )}
      {install.kind === 'failed' && <p role="alert" className="text-sm text-destructive">{install.error}</p>}
      <div className="flex flex-wrap gap-2">
        {report.installable.includes('xcode-clt') && (
          <Button type="button" disabled={install.kind === 'starting'} onClick={() => startInstall('xcode-clt')}>
            {install.kind === 'starting' && <LoaderCircle className="motion-safe:animate-spin" aria-hidden />}
            {t('firstRun.requirementsStep.installTools')}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={checkAgain}>{t('firstRun.requirementsStep.checkAgain')}</Button>
      </div>
    </div>
  );
}
