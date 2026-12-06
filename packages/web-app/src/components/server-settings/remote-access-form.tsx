import { SUGGESTED_SIGNALING_URL } from '@agent-remote-control/protocol/remote-link';
import { SETTING_SCHEMAS } from '@agent-remote-control/protocol/settings';
import { ExternalLink } from 'lucide-react';
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useConnection } from '../../connection/connection-context.js';
import { issueText, serverText } from '../../i18n/server-message.js';
import { randomId } from '../../lib/random-id.js';
import { cn } from '../../lib/utils.js';
import { Badge } from '../ui/badge.js';
import { Input } from '../ui/input.js';
import { Label } from '../ui/label.js';
import { RadioGroup, RadioGroupItem } from '../ui/radio-group.js';
import { Switch } from '../ui/switch.js';

import { useSettingView } from './use-setting-views.js';


const REMOTE_ACCESS_DOCS = 'https://github.com/douglasjunior/agent-remote-control/blob/main/docs/WEB.md#remote-access';

type ServerChoice = 'public' | 'own';

type RemoteAccessFormProps = {
  /** Used to build the ids of the fields. */
  readonly id: string;
  /** Called when a change is saved, so the caller asks for the remote link again. */
  readonly onSaved: () => void;
};

/**
 * The switch that turns remote access on and off, with the choice of the signaling server it goes through: ARC's
 * public one or the user's own. Every change saves at once; while it is on, a changed server saves too (a typed
 * address when the field loses focus or Enter is pressed). It is the one place outside Settings that saves remote
 * access, shared by the first-run wizard and the share dialog.
 */
export function RemoteAccessForm({ id, onSaved }: RemoteAccessFormProps) {
  const { t } = useTranslation('settings');
  const { connection } = useConnection();
  const enabledView = useSettingView('REMOTE_ENABLED');
  const urlView = useSettingView('REMOTE_URL');
  const enabled = enabledView?.kind === 'boolean' && enabledView.value;
  const savedUrl = urlView?.kind === 'text' ? urlView.value : '';
  const [picked, setPicked] = useState<ServerChoice | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<string | null>(null);

  const choice = picked ?? (savedUrl !== '' && savedUrl !== SUGGESTED_SIGNALING_URL ? 'own' : 'public');
  const address = typed ?? (savedUrl === SUGGESTED_SIGNALING_URL ? '' : savedUrl);
  // A setting only its environment variable sets cannot be changed from here, and none can before the server answers.
  const locked = enabledView === undefined || urlView === undefined || enabledView.envOnly || urlView.envOnly;

  // The caller's callback is an inline closure: reading it through an effect event keeps the subscription bound to
  // the connection alone.
  const saved = useEffectEvent(onSaved);
  useEffect(() => connection.onEvent((event) => {
    if (event.type !== 'settings.result' || event.requestId !== pending.current) {
      return;
    }
    pending.current = null;
    setSaving(false);
    setError(event.ok ? null : serverText(event.error, event));
    if (event.ok) {
      saved();
    }
  }), [connection]);

  const send = (changes: Readonly<Record<string, boolean | string>>) => {
    const requestId = randomId();
    pending.current = requestId;
    setSaving(true);
    setError(null);
    connection.send({ type: 'settings.set', requestId, changes });
  };

  /** The address of the chosen server, or `null` after showing why it does not check. */
  const chosenUrl = (server: ServerChoice): string | null => {
    if (server === 'public') {
      return SUGGESTED_SIGNALING_URL;
    }
    const parsed = SETTING_SCHEMAS.REMOTE_URL.safeParse(address);
    if (!parsed.success || parsed.data === '') {
      setError(parsed.success ? t('remoteAccess.enterAddress') : issueText(parsed.error.issues[0]!.message));
      return null;
    }
    return parsed.data;
  };

  const toggle = (on: boolean) => {
    if (!on) {
      send({ REMOTE_ENABLED: false });
      return;
    }
    const url = chosenUrl(choice);
    if (url !== null) {
      send({ REMOTE_ENABLED: true, REMOTE_URL: url });
    }
  };

  const pick = (next: ServerChoice) => {
    setPicked(next);
    setError(null);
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
                onChange={event => setTyped(event.target.value)}
                onBlur={commitAddress}
                onKeyDown={event => event.key === 'Enter' && commitAddress()}
                placeholder="https://arc.example.com"
                spellCheck={false}
                disabled={disabled}
                aria-invalid={error !== null}
              />
            </div>
          )}
        </ServerOption>
      </RadioGroup>
      {error !== null && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <p className="text-xs leading-snug text-muted-foreground">
        {t('remoteAccess.trust')}
        {' '}
        <a
          href={REMOTE_ACCESS_DOCS}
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
