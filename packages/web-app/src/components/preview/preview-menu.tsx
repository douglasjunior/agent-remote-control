import { EllipsisVertical, KeyRound, SquareTerminal } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { IconButton } from '../icon-button.js';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu.js';

import { PreviewCommandsDialog } from './preview-commands-dialog.js';
import { PreviewVariablesDialog } from './preview-variables-dialog.js';
import { useVariablesMissing } from './use-variables-missing.js';


/**
 * The menu of the preview bar: the commands and the variables of the project's preview once it is `configured`, then
 * `children`, the items of the panel's transport. A dot marks that some variable has no value.
 */
export function PreviewMenu({ project, configured, children }: { readonly project: string; readonly configured: boolean; readonly children?: ReactNode }) {
  const { t } = useTranslation('preview');
  const [dialog, setDialog] = useState<'commands' | 'variables' | null>(null);
  const missing = useVariablesMissing(project);
  const close = () => setDialog(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<IconButton variant="ghost" label={missing ? t('bar.moreMissing') : t('bar.more')} />}>
          <EllipsisVertical />
          {missing && <span aria-hidden className="absolute top-1 right-1 size-2 rounded-full bg-amber-500" />}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          {configured && (
            <>
              <DropdownMenuItem onClick={() => setDialog('commands')}>
                <SquareTerminal aria-hidden />
                {t('editor.open')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDialog('variables')}>
                <KeyRound aria-hidden />
                {missing ? t('variables.openMissing') : t('variables.open')}
              </DropdownMenuItem>
            </>
          )}
          {children}
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog === 'commands' && <PreviewCommandsDialog project={project} onClose={close} />}
      {dialog === 'variables' && <PreviewVariablesDialog project={project} onClose={close} />}
    </>
  );
}
