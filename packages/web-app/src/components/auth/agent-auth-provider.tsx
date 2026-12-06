import { createContext, type MouseEvent, type ReactNode, useContext, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';

import { i18n } from '../../i18n/i18n.js';
import { serverText } from '../../i18n/server-message.js';
import { settingsPath, settingsState } from '../settings-hub/settings-paths.js';
import { Button } from '../ui/button.js';

import { LoginCode, LoginLink } from './agent-login-card.js';
import { type AgentLoginState, IDLE } from './agent-login-state.js';
import { type AgentAuthView, useAgentAuthStatus } from './use-agent-auth-status.js';


const SUCCESS_TOAST_MS = 5_000;

const toastId = (agentId: string) => `auth-${agentId}`;

export type AgentAuth = AgentAuthView & {
  /** Some agent is not logged in. */
  readonly needsLogin: boolean;
};

const AgentAuthContext = createContext<AgentAuth | null>(null);

// eslint-disable-next-line react-refresh/only-export-components
export function useAgentAuth(): AgentAuth {
  return useContext(AgentAuthContext)!;
}

/** The name an agent is shown by, once the login check answered; its id until then or outside the provider. */
// eslint-disable-next-line react-refresh/only-export-components
export function useAgentDisplayName(agentId: string | undefined): string | undefined {
  const agents = useContext(AgentAuthContext)?.agents;
  return agents?.find(agent => agent.agentId === agentId)?.displayName ?? agentId;
}

/**
 * A toast action that keeps its toast: sonner removes a toast after any action click that does not prevent the
 * default, and here the login state, not the click, decides what the toast shows next.
 */
function keepToast(onClick: () => void) {
  return (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    onClick();
  };
}

/**
 * Owns the login state of the agents for the whole app: the settings hub reads it, the header marks the gear while an
 * agent needs a login, and one toast per agent that cannot run until it is logged in or whose login is in progress
 * shows here. Those toasts never time out and cannot be dismissed; they go away when the agent is logged in or the
 * login is cancelled. A code the user has to paste is typed in the Agents section of the hub, which the toast opens.
 * The toast has one action button (sonner ignores a second one on a toast that cannot be dismissed), so Cancel sits in
 * the description there.
 */
export function AgentAuthProvider({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation('access');
  const location = useLocation();
  const navigate = useNavigate();
  const names = useRef(new Map<string, string>());
  const shown = useRef(new Set<string>());
  const openLogins = useRef<(() => void) | undefined>(undefined);
  const auth = useAgentAuthStatus((agentId) => {
    toast.success(i18n.t('agentAuth.loggedIn', { ns: 'access', name: names.current.get(agentId) ?? agentId }), {
      id: toastId(agentId),
      duration: SUCCESS_TOAST_MS,
      dismissible: true,
    });
    shown.current.delete(agentId);
  });
  const { agents, loginStates, login, submitCode, cancel } = auth;
  const needsLogin = useMemo(() => agents?.some(agent => agent.status === 'unauthenticated') ?? false, [agents]);
  const value = useMemo(
    () => ({ agents, loginStates, login, submitCode, cancel, needsLogin }),
    [agents, loginStates, login, submitCode, cancel, needsLogin],
  );

  useEffect(() => {
    openLogins.current = () => void navigate(settingsPath('agents'), { state: settingsState(location) });
  }, [navigate, location]);

  useEffect(() => {
    if (agents === null) {
      return;
    }
    const wanted = new Set<string>();
    for (const agent of agents) {
      names.current.set(agent.agentId, agent.displayName);
      const state: AgentLoginState = loginStates[agent.agentId] ?? IDLE;
      if (state.kind === 'idle' && agent.status !== 'unauthenticated') {
        continue;
      }
      wanted.add(agent.agentId);
      const base = { id: toastId(agent.agentId), duration: Infinity, dismissible: false } as const;
      const name = agent.displayName;
      switch (state.kind) {
        case 'idle':
          toast.warning(t('agentAuth.notLoggedIn', { name }), {
            ...base,
            action: { label: t('agentAuth.authenticate'), onClick: keepToast(() => login(agent.agentId)) },
          });
          break;
        case 'starting':
          toast.loading(t('agentAuth.starting', { name }), base);
          break;
        case 'waiting':
          toast.loading(t('agentAuth.logIn', { name }), {
            ...base,
            description: (
              <span className="flex flex-col gap-1.5">
                <LoginLink url={state.url} />
                {state.code && <LoginCode code={state.code} />}
              </span>
            ),
            action: { label: t('actions.cancel', { ns: 'common' }), onClick: keepToast(() => cancel(agent.agentId)) },
          });
          break;
        case 'verifying':
          toast.loading(t('agentAuth.checkingCode'), {
            ...base,
            description: t('agentAuth.finishing', { name }),
            action: { label: t('actions.cancel', { ns: 'common' }), onClick: keepToast(() => cancel(agent.agentId)) },
          });
          break;
        case 'prompt':
          toast.loading(t('agentAuth.logIn', { name }), {
            ...base,
            description: (
              <span className="flex flex-col gap-1.5">
                <LoginLink url={state.url} />
                <span>{t('agentAuth.pasteCode')}</span>
                <Button type="button" variant="outline" size="xs" className="self-start" onClick={() => cancel(agent.agentId)}>
                  {t('actions.cancel', { ns: 'common' })}
                </Button>
              </span>
            ),
            action: { label: t('agentAuth.enterCode'), onClick: keepToast(() => openLogins.current?.()) },
          });
          break;
        case 'failed':
          toast.error(t('agentAuth.failed', { name }), {
            ...base,
            description: serverText(state.reason, state),
            action: { label: t('actions.retry', { ns: 'common' }), onClick: keepToast(() => login(agent.agentId)) },
          });
          break;
      }
    }
    for (const agentId of shown.current) {
      if (!wanted.has(agentId)) {
        toast.dismiss(toastId(agentId));
      }
    }
    shown.current = wanted;
  }, [agents, loginStates, login, cancel, t]);

  return <AgentAuthContext.Provider value={value}>{children}</AgentAuthContext.Provider>;
}
