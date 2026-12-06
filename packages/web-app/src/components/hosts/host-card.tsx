import { ExternalLink, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { displayName, type KnownHost } from '../../connection/known-hosts.js';
import { cn } from '../../lib/utils.js';
import { IconButton } from '../icon-button.js';
import { TitleInput } from '../title-input.js';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '../ui/alert-dialog.js';
import { Badge } from '../ui/badge.js';
import { buttonVariants } from '../ui/button.js';

import { hostPath } from './host-paths.js';
import type { HostState } from './host-state.js';


const TONE_VARIANT = { good: 'default', pending: 'secondary', bad: 'destructive' } as const;

/** One computer the browser knows: its name, how it is doing, and the ways to open, rename or forget it. */
export function HostCard({ host, state, onRename, onRemove }: {
  readonly host: KnownHost;
  readonly state: HostState;
  readonly onRename: (name: string) => void;
  readonly onRemove: () => void;
}) {
  const { t } = useTranslation('access');
  const [renaming, setRenaming] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const name = displayName(host);

  return (
    <li className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {renaming
            ? <TitleInput title={name} label={t('hostCard.nameOf', { name })} onSave={onRename} onDone={() => setRenaming(false)} />
            : <h3 className="truncate text-base font-semibold">{name}</h3>}
          <p className="font-mono text-xs text-muted-foreground">{host.instanceId.slice(0, 8)}</p>
        </div>
        <Badge variant={TONE_VARIANT[state.tone]}>{state.label}</Badge>
      </div>
      {state.note && <p className="text-[13px] leading-snug text-muted-foreground">{state.note}</p>}
      <div className="flex items-center justify-between gap-2">
        <a href={hostPath(host.instanceId)} className={cn(buttonVariants({ size: 'sm' }), 'gap-1.5')}>
          <ExternalLink aria-hidden />
          {t('hostCard.open', { name })}
        </a>
        <div className="flex gap-1">
          <IconButton variant="ghost" label={t('hostCard.rename', { name })} onClick={() => setRenaming(true)}>
            <Pencil />
          </IconButton>
          <IconButton variant="ghost" label={t('hostCard.remove', { name })} className="text-muted-foreground hover:text-destructive" onClick={() => setConfirming(true)}>
            <Trash2 />
          </IconButton>
        </div>
      </div>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('hostCard.removeTitle', { name })}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('hostCard.removeDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('hostCard.keep')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirming(false);
                onRemove();
              }}
            >
              {t('actions.remove', { ns: 'common' })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}
