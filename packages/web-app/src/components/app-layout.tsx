import { PanelLeftClose, PanelLeftOpen, Plus, Settings } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';

import { ArtifactsProvider } from '../artifacts/artifacts-context.js';
import { useConnection } from '../connection/connection-context.js';
import { ConversationsProvider, useConversations } from '../conversations/conversations-context.js';
import { useHostNavigation } from '../host/use-host-navigation.js';
import { listPlacement } from '../lib/side-panel-room.js';
import { useMediaQuery } from '../lib/use-media-query.js';
import { useStoredFlag } from '../lib/use-stored-flag.js';
import { useStoredWidth } from '../lib/use-stored-width.js';
import { useWindowWidth } from '../lib/use-window-width.js';
import { cn } from '../lib/utils.js';
import { MissingTokenPage } from '../pages/missing-token-page.js';

import { AmbientGlow } from './ambient-glow.js';
import type { AppOutletContext } from './app-outlet-context.js';
import { AgentAuthProvider, useAgentAuth } from './auth/agent-auth-provider.js';
import { ConnectionBadge } from './connection-badge.js';
import { ConversationList } from './conversation-list.js';
import { DesktopUpdateToast } from './desktop/desktop-update-toast.js';
import { FirstRun } from './first-run/first-run.js';
import { HOME_PATH, homeFocusState } from './home/home-paths.js';
import { IconButton } from './icon-button.js';
import { PanelResizer } from './panel-resizer.js';
import { SettingsViewsProvider } from './server-settings/settings-views-provider.js';
import { SETTINGS_PATH, settingsState } from './settings-hub/settings-paths.js';
import { RemoteLinkProvider } from './share/remote-link-provider.js';
import { ShareDialog } from './share/share-dialog.js';
import { ShellProblemToast } from './shell/shell-problem-toast.js';
import { Button, buttonVariants } from './ui/button.js';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from './ui/sheet.js';
import { Toaster } from './ui/sonner.js';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip.js';
import { UsageIndicator } from './usage/usage-indicator.js';


export function AppLayout() {
  const { hasToken } = useConnection();
  const { t } = useTranslation();

  if (!hasToken) {
    return <MissingTokenPage />;
  }

  return (
    <ConversationsProvider>
      <ArtifactsProvider>
        <AgentAuthProvider>
          <SettingsViewsProvider>
            <RemoteLinkProvider>
              <AmbientGlow />
              <AppShell />
              <FirstRun />
              <Toaster position="bottom-right" toastOptions={{ closeButtonAriaLabel: t('actions.close') }} />
              <DesktopUpdateToast />
              <ShellProblemToast />
            </RemoteLinkProvider>
          </SettingsViewsProvider>
        </AgentAuthProvider>
      </ArtifactsProvider>
    </ConversationsProvider>
  );
}

/** From this width the conversation list docks beside the page; below it the list is a drawer. */
const DOCKED_QUERY = '(min-width: 768px)';
const CONVERSATION_LIST_ID = 'conversation-list';
const LIST_WIDTH_KEY = 'arc.conversationListWidth';

function AppShell() {
  const { t } = useTranslation();
  const { status, transport } = useConnection();
  const { needsLogin } = useAgentAuth();
  const location = useLocation();
  const navigate = useNavigate();
  useHostNavigation();
  const { createConversation } = useConversations();
  const docked = useMediaQuery(DOCKED_QUERY);
  const [dockOpen, setDockOpen] = useStoredFlag('arc.conversationListOpen', false);
  const [storedListWidth, setListWidth] = useStoredWidth(LIST_WIDTH_KEY);
  const list = listPlacement(useWindowWidth(), storedListWidth);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [headerActions, setHeaderActions] = useState<HTMLElement | null>(null);
  const listOpen = docked ? dockOpen : drawerOpen;
  const toggleList = () => (docked ? setDockOpen(!dockOpen) : setDrawerOpen(true));
  const showConversations = () => (docked ? setDockOpen(true) : setDrawerOpen(true));
  const outletContext: AppOutletContext = { conversationListWidth: docked && dockOpen ? list.width : 0, showConversations, headerActions };
  const newConversation = () => (location.pathname === HOME_PATH
    ? void navigate(HOME_PATH, { replace: true, state: homeFocusState() })
    : createConversation());

  return (
    <div className="relative z-10 flex h-dvh">
      {docked && (
        <aside id={CONVERSATION_LIST_ID} hidden={!dockOpen} className="relative shrink-0 border-r" style={{ width: list.width }}>
          <ConversationList />
          <PanelResizer edge="right" label={t('panelResizer.conversations')} controls={CONVERSATION_LIST_ID} placement={list} onResize={setListWidth} />
        </aside>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="@container border-b">
          <div className="flex items-center justify-between gap-1 px-3 py-2 sm:gap-2 sm:px-4">
            <div className="flex min-w-0 items-center gap-1 sm:gap-2">
              <IconButton
                variant="ghost"
                label={listOpen ? t('appLayout.hideConversations') : t('appLayout.showConversations')}
                aria-expanded={listOpen}
                aria-controls={docked ? CONVERSATION_LIST_ID : undefined}
                onClick={toggleList}
              >
                {listOpen ? <PanelLeftClose /> : <PanelLeftOpen />}
              </IconButton>
              <Button size="sm" aria-label={t('appLayout.newConversation')} className="shrink-0" onClick={newConversation}>
                <Plus />
                <span className="hidden @xl:inline">{t('appLayout.newConversation')}</span>
              </Button>
              <h1 className="hidden min-w-0 truncate text-sm font-semibold @xl:block">Agent Remote Control</h1>
            </div>
            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
              <Tooltip>
                <TooltipTrigger render={<Link to={SETTINGS_PATH} state={settingsState(location)} aria-label={needsLogin ? t('appLayout.settingsLoginNeeded') : t('appLayout.settings')} className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'relative')} />}>
                  <Settings />
                  {needsLogin && <span aria-hidden className="absolute top-1.5 right-1.5 size-2 rounded-full bg-destructive" />}
                </TooltipTrigger>
                <TooltipContent>{t('appLayout.settings')}</TooltipContent>
              </Tooltip>
              <UsageIndicator />
              <ConnectionBadge status={status} transport={transport} />
              <ShareDialog />
              <div ref={setHeaderActions} className="contents" />
            </div>
          </div>
        </header>
        <main className="min-h-0 flex-1">
          <Outlet context={outletContext} />
        </main>
      </div>
      {!docked && (
        <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
          <SheetContent side="left">
            <SheetHeader className="sr-only">
              <SheetTitle>{t('appLayout.conversations')}</SheetTitle>
              <SheetDescription>{t('appLayout.pickConversation')}</SheetDescription>
            </SheetHeader>
            <ConversationList onNavigate={() => setDrawerOpen(false)} />
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}
