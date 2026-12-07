import { REMOTE_ACCESS_DOCS_URL, SUGGESTED_SIGNALING_URL } from '@agent-remote-control/protocol/remote-link';
import { SETTING_SCHEMAS } from '@agent-remote-control/protocol/settings';
import { ExternalLink } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useConnection } from '../../connection/connection-context.js';
import { issueText } from '../../i18n/server-message.js';
import { cn } from '../../lib/utils.js';
import { Badge } from '../ui/badge.js';
import { Input } from '../ui/input.js';
import { Label } from '../ui/label.js';
import { RadioGroup, RadioGroupItem } from '../ui/radio-group.js';
import { Switch } from '../ui/switch.js';

import { useSettingView } from './settings-views-provider.js';
import { useSaveSettings } from './use-save-settings.js';


type ServerChoice = 'public' | 'own';

/**
 * The switch that turns remote access on and off, with the choice of the signaling server it goes through: ARC's
 * public one or the user's own. Every change saves at once; while it is on, a changed server saves too (a typed
 * address when the field loses focus or Enter is pressed). It is the one place that saves remote access, shared by
 * Settings, the first-run wizard and the share dialog. What it shows is what the server has saved, except for a choice
 * or an address the user is still editing, which it marks as not saved. A page that reaches the server over remote
 * access cannot change it, since turning it off or moving it to another server would cut that page off at once.
 */
export function RemoteAccessForm({ id }: {
  /** Used to build the ids of the fields. */
  readonly id: string;
}) {
  const { t } = useTranslation('settings');
  const { transport } = useConnection();
  const { saving, failure, save, fail } = useSaveSettings();
  const enabledView = useSettingView('REMOTE_ENABLED');
  const urlView = useSettingView('REMOTE_URL');
  const enabled = enabledView?.kind === 'boolean' && enabledView.value;
  const savedUrl = urlView?.kind === 'text' ? urlView.value : '';
  // Turned on without an address, remote access stays off and no server is chosen: picking one saves it. Turned off,
  // the recommended server is preselected, since nothing applies until the switch is on.
  const savedChoice: ServerChoice | null = savedUrl === ''
    ? (enabled ? null : 'public')
    : (savedUrl === SUGGESTED_SIGNALING_URL ? 'public' : 'own');
  // What the user changed and has not saved yet; a save that succeeds clears it, so the form shows the saved values again.
  const [picked, setPicked] = useState<ServerChoice | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<string | null>(null);

  const choice = picked ?? savedChoice;
  const address = typed ?? (savedChoice === 'own' ? savedUrl : '');
  const unsaved = enabled && choice === 'own' && address.trim() !== savedUrl;
  const error = invalid ?? failure;
  const envLocked = enabledView?.envOnly === true || urlView?.envOnly === true;
  const remoteLocked = transport !== 'websocket';
  // None can change before the server reports the settings.
  const locked = enabledView === undefined || urlView === undefined || envLocked || remoteLocked;

  /** An edit makes the last error stale: the one of the address and the one of the last save alike. */
  const clearError = () => {
    setInvalid(null);
    fail(null);
  };

  const send = (changes: Readonly<Record<string, boolean | string>>) => {
    setInvalid(null);
    save(requestId => ({ type: 'settings.set', requestId, changes }), () => {
      setPicked(null);
      setTyped(null);
    });
  };

  /** The address of the chosen server, or `null` after showing why it does not check. */
  const chosenUrl = (server: ServerChoice): string | null => {
    if (server === 'public') {
      return SUGGESTED_SIGNALING_URL;
    }
    const parsed = SETTING_SCHEMAS.REMOTE_URL.safeParse(address);
    if (!parsed.success || parsed.data === '') {
      setInvalid(parsed.success ? t('remoteAccess.enterAddress') : issueText(parsed.error.issues[0]!.message));
      return null;
    }
    return parsed.data;
  };

  const toggle = (on: boolean) => {
    if (!on) {
      send({ REMOTE_ENABLED: false });
      return;
    }
    const url = chosenUrl(choice ?? 'public');
    if (url !== null) {
      send({ REMOTE_ENABLED: true, REMOTE_URL: url });
    }
  };

  const pick = (next: ServerChoice) => {
    setPicked(next);
    clearError();
    if (enabled && next === 'public') {
      send({ REMOTE_URL: SUGGESTED_SIGNALING_URL });
    }
  };

  const commitAddress = () => {
    if (!enabled || saving) {
      return;
    }
    const url = chosenUrl('own');
    if (url !== null && url !== savedUrl) {
      send({ REMOTE_URL: url });
    }
  };

  const switchId = `${id}-switch`;
  const inputId = `${id}-address`;
  const disabled = locked || saving;
  const unsavedId = `${id}-unsaved`;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <Label htmlFor={switchId}>{t('remoteAccess.label')}</Label>
        <Switch id={switchId} checked={enabled} disabled={disabled} onCheckedChange={toggle} />
      </div>
      <RadioGroup
        value={choice}
        onValueChange={value => pick(value as ServerChoice)}
        disabled={disabled}
        aria-label={t('remoteAccess.serverGroup')}
      >
        <ServerOption value="public" selected={choice === 'public'} title={t('remoteAccess.publicTitle')} badge={t('remoteAccess.recommended')}>
          <p className="pl-7 text-[13px] leading-snug text-muted-foreground">{t('remoteAccess.publicDescription')}</p>
        </ServerOption>
        <ServerOption value="own" selected={choice === 'own'} title={t('remoteAccess.ownTitle')}>
          {choice === 'own' && (
            <div className="flex flex-col gap-1.5 pl-7 pt-1">
              <Label htmlFor={inputId}>{t('remoteAccess.address')}</Label>
              <Input
                id={inputId}
                value={address}
                onChange={(event) => {
                  setTyped(event.target.value);
                  clearError();
                }}
                onBlur={commitAddress}
                onKeyDown={event => event.key === 'Enter' && commitAddress()}
                placeholder="https://arc.example.com"
                spellCheck={false}
                disabled={disabled}
                aria-invalid={error !== null}
                aria-describedby={unsaved ? unsavedId : undefined}
              />
              {unsaved && <p id={unsavedId} className="text-xs text-muted-foreground">{t('remoteAccess.unsaved')}</p>}
            </div>
          )}
        </ServerOption>
      </RadioGroup>
      {error !== null && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {envLocked && <p className="text-xs leading-snug text-muted-foreground">{t('remoteAccess.envLocked')}</p>}
      {remoteLocked && !envLocked && <p className="text-xs leading-snug text-muted-foreground">{t('remoteAccess.remoteLocked')}</p>}
      <p className="text-xs leading-snug text-muted-foreground">
        {t('remoteAccess.trust')}
        {' '}
        <a
          href={REMOTE_ACCESS_DOCS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 font-medium text-foreground underline underline-offset-4"
        >
          {t('remoteAccess.learnMore')}
          <ExternalLink className="size-3" aria-hidden />
        </a>
      </p>
    </div>
  );
}

type ServerOptionProps = {
  readonly value: ServerChoice;
  readonly selected: boolean;
  readonly title: string;
  readonly badge?: string;
  /** What follows the title: a line describing the server, or the field that names it. */
  readonly children?: ReactNode;
};

function ServerOption({ value, selected, title, badge, children }: ServerOptionProps) {
  return (
    <div className={cn('flex flex-col gap-1 rounded-lg border p-3', selected ? 'border-primary bg-primary/5' : 'border-border')}>
      <label className="flex items-center gap-3 text-sm font-medium">
        <RadioGroupItem value={value} />
        {title}
        {badge !== undefined && <Badge variant="secondary">{badge}</Badge>}
      </label>
      {children}
    </div>
  );
}
