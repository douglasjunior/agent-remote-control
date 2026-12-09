import { useTranslation } from 'react-i18next';

import { useHost } from '../../host/host-context.js';

import { MachineRequirements } from './machine-requirements.js';


/** Settings › General: the tools the projects use, for whoever skipped them in the first run. */
export function MachineToolsSection() {
  const { t } = useTranslation('access');
  const { onServerMachine } = useHost();

  return (
    <section aria-labelledby="settings-machine-tools" className="flex flex-col gap-2">
      <h4 id="settings-machine-tools" className="px-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
        {onServerMachine ? t('requirements.title') : t('requirements.titleElsewhere')}
      </h4>
      <p className="px-1 text-sm text-muted-foreground">{t('requirements.description')}</p>
      <MachineRequirements />
    </section>
  );
}
