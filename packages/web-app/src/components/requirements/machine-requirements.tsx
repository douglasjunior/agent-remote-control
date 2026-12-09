import type { RequirementCheck } from '@agent-remote-control/protocol/requirements';
import { Check, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useHost } from '../../host/host-context.js';
import { serverText } from '../../i18n/server-message.js';
import { Button } from '../ui/button.js';

import { useRequirements } from './use-requirements.js';


/**
 * The tools of the server's machine that the projects use (Git, Node.js and pnpm), in plain words, with what to do
 * about a missing one. On macOS a missing Git can be installed from a page on that machine; the server offers the
 * install to no other device, since the installer opens its window there.
 */
export function MachineRequirements() {
  const { t } = useTranslation('access');
  const { onServerMachine } = useHost();
  const { report, install, startInstall, checkAgain } = useRequirements(true);

  if (report === null) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {onServerMachine ? t('requirements.checking') : t('requirements.checkingElsewhere')}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="divide-y rounded-xl bg-card ring-1 ring-foreground/10">
        <RequirementRow name={t('requirements.git')} check={report.git} installed={t('requirements.gitInstalled')} missing={t('requirements.gitMissing')} />
        <RequirementRow
          name={t('requirements.node')}
          check={report.node}
          installed={t('requirements.nodeInstalled', { version: report.node.version })}
          missing={t('requirements.nodeMissing')}
        />
        <RequirementRow name={t('requirements.pnpm')} check={report.pnpm} installed={t('requirements.pnpmInstalled', { version: report.pnpm.version })} missing={t('requirements.pnpmMissing')} />
      </ul>
      {install.kind === 'started' && (
        <p role="status" className="text-sm text-muted-foreground">
          {t('requirements.finishInstaller')}
        </p>
      )}
      {install.kind === 'failed' && <p role="alert" className="text-sm text-destructive">{install.error}</p>}
      <div className="flex flex-wrap gap-2">
        {report.installable.includes('xcode-clt') && (
          <Button type="button" disabled={install.kind === 'starting'} onClick={() => startInstall('xcode-clt')}>
            {install.kind === 'starting' && <LoaderCircle className="motion-safe:animate-spin" aria-hidden />}
            {t('requirements.installTools')}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={checkAgain}>{t('requirements.checkAgain')}</Button>
      </div>
    </div>
  );
}

type RequirementRowProps = {
  readonly name: string;
  readonly check: RequirementCheck;
  readonly installed: string;
  /** What the tool is for, followed by the server's hint about what to do. */
  readonly missing: string;
};

function RequirementRow({ name, check, installed, missing }: RequirementRowProps) {
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      {check.ok
        ? <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        : <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />}
      <div className="flex flex-col gap-0.5 text-sm">
        <span className="font-medium">{name}</span>
        <span className="text-muted-foreground">
          {check.ok ? installed : `${missing} ${check.hint === undefined ? '' : serverText(check.hint, check)}`.trim()}
        </span>
      </div>
    </li>
  );
}
