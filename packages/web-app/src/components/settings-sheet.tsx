import type { Squad } from '@agent-remote-control/protocol/squad';
import { Pencil, Users } from 'lucide-react';
import type { CSSProperties } from 'react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';

import { useConnection } from '../connection/connection-context.js';
import { useConversations } from '../conversations/conversations-context.js';
import { emptyConversationView } from '../conversations/conversations-reducer.js';
import { serverText } from '../i18n/server-message.js';
import { agentIdentity } from '../lib/agent-identity.js';
import { profileSummary } from '../lib/role-profile.js';
import { cn } from '../lib/utils.js';

import { AgentMark } from './agent/agent-mark.js';
import { ChoiceSelect } from './artifacts/choice-select.js';
import { draftOf, type ProfileChoice, type ProfileDraft } from './settings/profile-choice.js';
import { RoleForm } from './settings/role-form.js';
import { useAgentOptions } from './settings/use-agent-options.js';
import { NEW_SQUAD_PATH, settingsState, squadsPath } from './settings-hub/settings-paths.js';
import { Badge } from './ui/badge.js';
import { Button, buttonVariants } from './ui/button.js';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from './ui/sheet.js';


/** The editor open in the sheet: one role's, or the one that applies to every role. */
const EVERY_ROLE = '*';

export function SettingsSheet({ conversationId, open, onOpenChange }: {
  readonly conversationId: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const { connection, status } = useConnection();
  const { state } = useConversations();
  const location = useLocation();
  const navigate = useNavigate();
  const [squads, setSquads] = useState<readonly Squad[]>([]);
  const view = state.byId[conversationId] ?? emptyConversationView;
  const options = useAgentOptions();
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The toast that confirms the change being saved, once the next `profiles` of this conversation arrives. */
  const savingLabel = useRef('');
  const firstSetup = !view.configured;
  const openEditor = editing ?? (firstSetup ? EVERY_ROLE : null);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'error' && (!event.conversationId || event.conversationId === conversationId)) {
      setError(serverText(event.message, event));
      savingLabel.current = '';
      setSaving(false);
    } else if (event.type === 'squads') {
      setSquads(event.squads);
    } else if (event.type === 'profiles' && event.conversationId === conversationId && savingLabel.current) {
      toast.success(savingLabel.current);
      savingLabel.current = '';
      setSaving(false);
      setEditing(null);
    }
  }), [connection, conversationId]);

  useEffect(() => {
    if (open && status === 'open') {
      connection.send({ type: 'squads.list' });
    }
  }, [connection, status, open]);

  const edit = (target: string | null) => {
    setError(null);
    setEditing(target);
  };

  const save = (roles: readonly string[] | undefined, label: string) => (choice: ProfileChoice) => {
    setError(null);
    setSaving(true);
    savingLabel.current = t('settingsSheet.saved', { label });
    connection.send({ type: 'profiles.set', conversationId, ...(roles && { roles: [...roles] }), ...choice });
  };

  const applySquad = (squadId: string) => {
    const squad = squads.find(candidate => candidate.id === squadId)!;
    setError(null);
    setEditing(null);
    setSaving(true);
    savingLabel.current = t('settingsSheet.squadApplied', { name: squad.name });
    connection.send({ type: 'squads.apply', conversationId, squadId });
  };

  const saveAsSquad = () => {
    const profiles = Object.fromEntries(view.profiles.filter(profile => profile.agent).map(profile => [profile.role, draftOf(profile)]));
    void navigate(NEW_SQUAD_PATH, { state: { returnTo: location.pathname, draft: { profiles } } });
  };

  const editorFor = (target: string, label: string, initial: ProfileDraft, roles: readonly string[] | undefined, saveLabel: string) => (
    <RoleForm
      key={target}
      label={label}
      agents={state.agents}
      initial={initial}
      options={options}
      saving={saving}
      error={error}
      saveLabel={saveLabel}
      onSave={save(roles, label)}
      onCancel={() => (target === EVERY_ROLE && firstSetup ? onOpenChange(false) : edit(null))}
    />
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{t('settingsSheet.title')}</SheetTitle>
          <SheetDescription>{t('settingsSheet.description')}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 pb-6">
          <section aria-label={t('settingsSheet.squad')} className="flex flex-col gap-3 rounded-xl border bg-card/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 text-sm">
                <span className="text-muted-foreground">{t('settingsSheet.current')}</span>
                <span className="font-medium">{view.appliedSquad ? t(view.customized ? 'settingsSheet.squadCustomized' : 'settingsSheet.squadName', { name: view.appliedSquad.name }) : t('settingsSheet.custom')}</span>
              </p>
              <Link to={squadsPath()} state={settingsState(location)} className={buttonVariants({ variant: 'link', size: 'sm', className: 'h-auto px-0' })}>
                {t('settingsSheet.manageSquads')}
              </Link>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ChoiceSelect
                label={t('settingsSheet.applySquad')}
                size="sm"
                value=""
                className="min-w-40 flex-1"
                disabled={squads.length === 0 || saving}
                choices={[{ value: '', label: squads.length === 0 ? t('settingsSheet.noSquad') : t('settingsSheet.applyPlaceholder') }, ...squads.map(squad => ({ value: squad.id, label: squad.name }))]}
                onChange={value => value && applySquad(value)}
              />
              <Button variant="outline" size="sm" disabled={!view.configured} onClick={saveAsSquad}>{t('settingsSheet.saveAsSquad')}</Button>
            </div>
            {error && openEditor === null && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </section>
          <section
            aria-label={t('settingsSheet.everyRole')}
            className={cn('rounded-xl border bg-card/60 p-3 transition-colors', openEditor === EVERY_ROLE && 'border-primary/50')}
          >
            <div className="flex items-center gap-3">
              <span className="grid size-[26px] shrink-0 place-items-center rounded-full border bg-muted text-muted-foreground">
                <Users className="size-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{t('settingsSheet.everyRole')}</p>
                <p className="text-xs text-muted-foreground">
                  {firstSetup
                    ? t('settingsSheet.firstSetup')
                    : t('settingsSheet.oneForAll', { count: view.profiles.length })}
                </p>
              </div>
              {openEditor !== EVERY_ROLE && (
                <Button variant="outline" size="sm" onClick={() => edit(EVERY_ROLE)}>{t('settingsSheet.setForEveryRole')}</Button>
              )}
            </div>
            {openEditor === EVERY_ROLE && editorFor(EVERY_ROLE, t('settingsSheet.everyRole'), {}, undefined, t('settingsSheet.applyToAll', { count: view.profiles.length }))}
          </section>
          <ul aria-label={t('settingsSheet.roles')} className="flex flex-col gap-2">
            {view.profiles.map((profile) => {
              const identity = agentIdentity(profile.role, profile.roleName);
              const isOpen = openEditor === profile.role;
              return (
                <li
                  key={profile.role}
                  style={{ '--c': identity.color } as CSSProperties}
                  className={cn(
                    'rounded-xl border bg-card/60 p-3 transition-colors',
                    isOpen && 'border-[color-mix(in_oklab,var(--c)_55%,transparent)] bg-[color-mix(in_oklab,var(--c)_6%,var(--card))]',
                  )}
                >
                  <div className="flex items-center gap-3">
                    <AgentMark role={profile.role} roleName={profile.roleName} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{identity.label}</p>
                      <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        <span className="truncate">{profileSummary(profile)}</span>
                        {profile.agent && !profile.agent.available && <Badge variant="destructive">{t('settingsSheet.notInstalled')}</Badge>}
                      </p>
                    </div>
                    {!isOpen && (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={t('settingsSheet.change', { role: identity.label })}
                        onClick={() => edit(profile.role)}
                      >
                        <Pencil className="size-3.5" />
                        <span className="hidden sm:inline">{t('settingsSheet.changeShort')}</span>
                      </Button>
                    )}
                  </div>
                  {isOpen && editorFor(
                    profile.role,
                    identity.label,
                    { agentId: profile.agent?.id, modelId: profile.model?.id, effortId: profile.effort?.id },
                    [profile.role],
                    t('actions.save'),
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </SheetContent>
    </Sheet>
  );
}
