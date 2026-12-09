import { createContext, type MouseEvent, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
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


export type AgentAuth = AgentAuthView & {
  /** Some agent is not logged in. */
  readonly needsLogin: boolean;
  /**
   * Tells the provider that a component shows the login of an agent, which then gets no toast; returns the call that
   * says it no longer does.
   */
  readonly showLoginOf: (agentId: string) => () => void;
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
 * agent needs a login (the place that says so, with the Authenticate of the Agents section). A login the user started
 * follows the user in one toast per agent, unless a component that shows that login is on screen: in progress, it holds
 * the link and the code and cannot be closed; failed, it says why until the failure is seen (its toast closed, or the
 * login shown); a completed login is thanked once. A code the user has to paste is typed in the Agents section of the
 * hub, which the toast opens. The toast has one action button (sonner ignores a second one on a toast that cannot be
 * dismissed), so Cancel sits in the description there.
 */
export function AgentAuthProvider({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation('access');
  const location = useLocation();
  const navigate = useNavigate();
  const names = useRef(new Map<string, string>());
  const shown = useRef(new Set<string>());
  /**
   * The id of the toast each agent shows. An id names one toast until it is dismissed: sonner removes a dismissed toast
   * by its id once it has faded out, which would take a new toast of the same id with it, so the next toast of that
   * agent takes a new id.
   */
  const toastIds = useRef(new Map<string, string>());
  const toastCount = useRef(0);
  const newToastId = (agentId: string, kind: 'login' | 'logged-in') => `auth-${agentId}-${kind}-${++toastCount.current}`;
  const openLogins = useRef<(() => void) | undefined>(undefined);
  /** How many components show the login of each agent. */
  const [loginsOnScreen, setLoginsOnScreen] = useState<Readonly<Record<string, number>>>({});
  const loginsOnScreenNow = useRef(loginsOnScreen);
  const auth = useAgentAuthStatus((agentId) => {
    if (loginsOnScreenNow.current[agentId]) {
      return;
    }
    toast.success(i18n.t('agentAuth.loggedIn', { ns: 'access', name: names.current.get(agentId) ?? agentId }), {
      id: newToastId(agentId, 'logged-in'),
      duration: SUCCESS_TOAST_MS,
    });
  });
  const { agents, loginStates, login, submitCode, cancel, markFailureSeen } = auth;
  const needsLogin = useMemo(() => agents?.some(agent => agent.status === 'unauthenticated') ?? false, [agents]);
  const showLoginOf = useCallback((agentId: string) => {
    const count = (change: number) => setLoginsOnScreen(counts => ({ ...counts, [agentId]: (counts[agentId] ?? 0) + change }));
    count(1);
    return () => count(-1);
  }, []);
  const value = useMemo(
    () => ({ agents, loginStates, login, submitCode, cancel, markFailureSeen, needsLogin, showLoginOf }),
    [agents, loginStates, login, submitCode, cancel, markFailureSeen, needsLogin, showLoginOf],
  );

  useEffect(() => {
    openLogins.current = () => void navigate(settingsPath('agents'), { state: settingsState(location) });
  }, [navigate, location]);

  useEffect(() => {
    loginsOnScreenNow.current = loginsOnScreen;
  }, [loginsOnScreen]);

  useEffect(() => {
    if (agents === null) {
      return;
    }
    const wanted = new Set<string>();
    for (const agent of agents) {
      names.current.set(agent.agentId, agent.displayName);
      const state: AgentLoginState = loginStates[agent.agentId] ?? IDLE;
      if (state.kind === 'idle' || (state.kind === 'failed' && state.seen) || loginsOnScreen[agent.agentId]) {
        continue;
      }
      wanted.add(agent.agentId);
      const id = toastIds.current.get(agent.agentId) ?? newToastId(agent.agentId, 'login');
      toastIds.current.set(agent.agentId, id);
      // Sonner updates the toast of an id in place, keeping what an update leaves out, so each state sets every option.
      const base = {
        id,
        duration: Infinity,
        dismissible: false,
        closeButton: false,
        onDismiss: undefined,
        description: undefined,
        action: undefined,
      } as const;
      const name = agent.displayName;
      switch (state.kind) {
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
            dismissible: true,
            closeButton: true,
            // Sonner also calls it when the provider removes the toast: the login is then on screen or has moved on.
            onDismiss: () => {
              if (toastIds.current.get(agent.agentId) === id) {
                toastIds.current.delete(agent.agentId);
              }
              markFailureSeen(agent.agentId);
            },
            description: serverText(state.reason, state),
            action: { label: t('actions.retry', { ns: 'common' }), onClick: keepToast(() => login(agent.agentId)) },
          });
          break;
      }
    }
    for (const agentId of shown.current) {
      const id = toastIds.current.get(agentId);
      if (!wanted.has(agentId) && id !== undefined) {
        toastIds.current.delete(agentId);
        toast.dismiss(id);
      }
    }
    shown.current = wanted;
  }, [agents, loginStates, loginsOnScreen, login, cancel, markFailureSeen, t]);

  return <AgentAuthContext.Provider value={value}>{children}</AgentAuthContext.Provider>;
}
