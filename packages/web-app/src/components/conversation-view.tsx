import { NOT_CONFIGURED_NOTICE_ID } from '@agent-remote-control/protocol/conversation-entry';
import { MonitorPlay, PanelRightClose, PanelRightOpen, Pencil } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { isClosed } from '../artifacts/artifact-tree.js';
import { useBoard } from '../artifacts/use-board.js';
import { useConnection } from '../connection/connection-context.js';
import { conversationPath, previewPath } from '../conversations/conversation-paths.js';
import { useConversations } from '../conversations/conversations-context.js';
import { emptyConversationView } from '../conversations/conversations-reducer.js';
import { openQuestions } from '../conversations/open-question.js';
import { deriveTeam } from '../conversations/team-state.js';
import { useDelivery } from '../conversations/use-delivery.js';
import { useEarlierEntries } from '../conversations/use-earlier-entries.js';
import { usePresence } from '../conversations/use-presence.js';
import { agentIdentity } from '../lib/agent-identity.js';
import { CHAT_MIN_WIDTH, PREVIEW_PANEL_WIDTH, sidePanelQueries, SQUAD_PANEL_WIDTH } from '../lib/side-panel-room.js';
import { useMediaQuery } from '../lib/use-media-query.js';
import { useStoredFlag } from '../lib/use-stored-flag.js';
import { cn } from '../lib/utils.js';

import { AgentMark } from './agent/agent-mark.js';
import { useAppOutlet } from './app-outlet-context.js';
import { ArtifactBoard } from './artifacts/artifact-board.js';
import { ArtifactPane } from './artifacts/artifact-pane.js';
import { Composer } from './composer.js';
import { ConversationNav } from './conversation-nav.js';
import { AnswerInputProvider } from './entries/answer-input.js';
import { FeedList, type FeedHandle } from './entries/feed-list.js';
import type { QuestionAnswer } from './entries/question-card.js';
import { HeaderActions } from './header-actions.js';
import { HeldMessageNotice } from './held-message-notice.js';
import { IconButton } from './icon-button.js';
import { PreviewPanel } from './preview/preview-panel.js';
import { rememberPreviewService } from './preview/preview-service-memory.js';
import { defaultConversationProject, previewTargetValue, rememberPreviewTarget } from './preview/use-target-choices.js';
import { SettingsSheet } from './settings-sheet.js';
import { SquadPanel } from './squad/squad-panel.js';
import { squadNeedsAttention, squadStatus } from './squad/squad-status.js';
import { TeamIntro } from './team-intro.js';
import { TitleInput } from './title-input.js';


/** Below this width the conversation shows one section at a time (chat, tasks, preview or squad) and the preview and squad have no side panel. */
const COMPACT_QUERY = '(max-width: 819px)';
/** The width of the docked conversation list (`w-72` in `AppLayout`), which the side panels share the viewport with. */
const CONVERSATION_LIST_WIDTH = 288;
const SQUAD_PANEL_ID = 'squad-panel';
const SQUAD_OPEN_KEY = 'arc.squadPanelOpen';
const PREVIEW_PANEL_ID = 'preview-panel';
const PREVIEW_OPEN_KEY = 'arc.previewPanelOpen';

/**
 * The section of the conversation the route asks for: the chat, the mission board, one of its artifacts, the preview or the
 * squad, which a wide window shows as side panels next to the chat.
 */
export type ConversationPane =
  | { readonly kind: 'chat' }
  | { readonly kind: 'board' }
  | { readonly kind: 'artifact'; readonly artifactId: string }
  | { readonly kind: 'preview' }
  | { readonly kind: 'squad' };

export function ConversationView({ conversationId, pane = { kind: 'chat' }, initialPrompt = '' }: {
  readonly conversationId: string;
  readonly pane?: ConversationPane;
  /** Text the composer starts with, for the user to finish and send. */
  readonly initialPrompt?: string;
}) {
  const { t } = useTranslation();
  const { connection, status } = useConnection();
  const { state, renameConversation, heldMessages, returnedMessages, returnHeldMessage, acknowledgeReturned } = useConversations();
  const [renaming, setRenaming] = useState(false);
  const { board, projects } = useBoard(conversationId);
  const previewTasks = useMemo(
    () => Object.values(board.byId).flatMap(artifact => artifact.type === 'task' && artifact.projectName !== null ? [{ id: artifact.id, title: artifact.title, projectName: artifact.projectName }] : []),
    [board.byId],
  );
  const defaultPreviewProject = useMemo(
    () => defaultConversationProject(Object.values(board.byId), projects),
    [board.byId, projects],
  );
  const openTasks = Object.values(board.byId).filter(artifact => artifact.type === 'task' && !isClosed(artifact.status)).length;
  const view = state.byId[conversationId] ?? emptyConversationView;
  const title = state.list.find(item => item.id === conversationId)?.title ?? t('conversationView.untitled');
  const [settingsRequested, setSettingsRequested] = useState(false);
  const [settingsDismissed, setSettingsDismissed] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const feed = useRef<FeedHandle>(null);
  const questionPending = useRef(false);
  const navigate = useNavigate();
  const compact = useMediaQuery(COMPACT_QUERY);
  const [panelOpen, setPanelOpen] = useStoredFlag(SQUAD_OPEN_KEY, true);
  const [previewOpen, setPreviewOpen] = useStoredFlag(PREVIEW_OPEN_KEY, false);
  const { conversationListVisible } = useAppOutlet();
  const queries = sidePanelQueries(conversationListVisible ? CONVERSATION_LIST_WIDTH : 0);
  const squadTight = useMediaQuery(queries.squadAlone);
  const previewTight = useMediaQuery(queries.previewAlone);
  const bothTight = useMediaQuery(queries.both);
  // A panel the window has no room for stays closed while the window is narrow, whatever the person chose; the preview wins the room.
  const previewDocked = previewOpen && !previewTight;
  const squadDocked = panelOpen && (previewDocked ? !bothTight : !squadTight);
  const squadPane = pane.kind === 'squad' && compact;
  const previewPane = pane.kind === 'preview' && compact;
  const previewVisible = compact ? previewPane : previewDocked;
  const [previewMounted, setPreviewMounted] = useState(previewVisible);
  if (previewVisible && !previewMounted) {
    setPreviewMounted(true);
  }
  const chatShown = pane.kind === 'chat' || ((pane.kind === 'squad' || pane.kind === 'preview') && !compact);
  const [suggestion, setSuggestion] = useState({ text: initialPrompt, nonce: 0 });
  const draftMessage = (text: string) => setSuggestion(current => ({ text, nonce: current.nonce + 1 }));
  const draftFromPreview = (text: string) => {
    draftMessage(text);
    if (compact) {
      void navigate(conversationPath(conversationId));
    }
  };
  const noAgents = state.agents.length === 0;

  useEffect(() => {
    if (status !== 'open') {
      return;
    }
    connection.send({ type: 'conversation.history', conversationId });
    connection.send({ type: 'profiles.get', conversationId });
    connection.send({ type: 'artifacts.list', conversationId });
  }, [connection, status, conversationId]);

  useEffect(() => {
    if (status === 'open' && noAgents) {
      connection.send({ type: 'agents.list' });
    }
  }, [connection, status, noAgents]);

  /** A squad saved or deleted may change whether this conversation's profiles still match the squad it applied. */
  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'squads') {
      connection.send({ type: 'profiles.get', conversationId });
    } else if (event.type === 'preview.focus' && event.conversationId === conversationId) {
      rememberPreviewTarget(conversationId, previewTargetValue(event.target));
      if (event.service !== undefined) {
        rememberPreviewService(conversationId, event.target.project, event.service);
      }
      if (compact) {
        void navigate(previewPath(conversationId));
      } else {
        setPreviewOpen(true);
      }
    }
  }), [connection, conversationId, compact, navigate, setPreviewOpen]);

  useEffect(() => {
    if (compact || (pane.kind !== 'squad' && pane.kind !== 'preview')) {
      return;
    }
    (pane.kind === 'squad' ? setPanelOpen : setPreviewOpen)(true);
    void navigate(conversationPath(conversationId), { replace: true });
  }, [pane.kind, compact, setPanelOpen, setPreviewOpen, navigate, conversationId]);

  // The feed can only scroll to the question once the chat it lives in is shown.
  useEffect(() => {
    if (chatShown && questionPending.current) {
      questionPending.current = false;
      requestAnimationFrame(() => feed.current?.goToQuestion());
    }
  }, [chatShown]);

  const handleAnswer = (questionId: string, answer: QuestionAnswer) => {
    connection.send({ type: 'question.answer', conversationId, questionId, answer });
  };

  const handleRetryNow = () => {
    connection.send({ type: 'retry.now', conversationId });
  };

  const handleStopRetrying = () => {
    connection.send({ type: 'retry.stop', conversationId });
  };

  const handleContinue = (workId: string) => {
    connection.send({ type: 'work.resume', conversationId, workId });
  };

  const held = heldMessages.get(conversationId);
  const returned = returnedMessages.get(conversationId);
  const [seenReturned, setSeenReturned] = useState<typeof returned>(undefined);
  if (returned !== seenReturned) {
    setSeenReturned(returned);
    if (returned) {
      setSuggestion(current => ({ text: returned.text, nonce: current.nonce + 1 }));
    }
  }
  useEffect(() => {
    if (returned) {
      acknowledgeReturned(conversationId);
    }
  }, [returned, conversationId, acknowledgeReturned]);

  const needsSettings = view.profilesLoaded && !view.configured && !settingsDismissed;
  const handleSettingsOpenChange = (open: boolean) => {
    setSettingsRequested(open);
    if (!open) {
      setSettingsDismissed(true);
      if (!view.configured) {
        returnHeldMessage(conversationId);
      }
    }
  };

  const running = view.state !== 'idle';
  const entries = useMemo(
    () => view.entryIds.filter(id => !(view.configured && id === NOT_CONFIGURED_NOTICE_ID)).map(id => view.entries[id]),
    [view.entryIds, view.entries, view.configured],
  );
  const earlier = useEarlierEntries(conversationId, view);
  const questionIds = useMemo(() => openQuestions(entries).map(({ id }) => id), [entries]);
  const team = useMemo(() => deriveTeam(entries, running, view.interrupted), [entries, running, view.interrupted]);
  usePresence(team);
  const delivery = useDelivery(entries, running);
  const toggleFocus = useCallback((role: string) => setFocus(current => (current === role ? null : role)), []);
  const selectStation = useCallback((role: string) => {
    toggleFocus(role);
    if (team.find(member => member.role === role)?.state !== 'waiting') {
      return;
    }
    if (chatShown) {
      requestAnimationFrame(() => feed.current?.goToQuestion());
    } else {
      questionPending.current = true;
      void navigate(conversationPath(conversationId));
    }
  }, [team, toggleFocus, chatShown, navigate, conversationId]);
  const attention = squadNeedsAttention(team);
  const tally = squadStatus(team);
  const tallyText = [
    ...(tally.working > 0 ? [t('squadPanel.working', { count: tally.working, ns: 'squads' })] : []),
    ...(tally.waiting ? [t('squadPanel.needsAnswer', { ns: 'squads' })] : []),
    ...(tally.stopped > 0 ? [t('squadPanel.stopped', { count: tally.stopped, ns: 'squads' })] : []),
  ].join(' · ');
  const focusedLabel = focus === null ? null : agentIdentity(focus, team.find(member => member.role === focus)?.roleName).label;

  const section = pane.kind === 'board' || pane.kind === 'artifact' ? 'tasks' : squadPane ? 'squad' : previewPane ? 'preview' : 'chat';
  const header = (
    <div className={cn('flex items-center gap-3 border-b py-2', compact ? 'min-h-[52px] px-4' : 'min-h-[60px] px-5')}>
      {renaming
        ? (
          <TitleInput
            title={title}
            label={t('conversationView.titleLabel')}
            onSave={next => renameConversation(conversationId, next)}
            onDone={() => setRenaming(false)}
            className="min-w-0 flex-1 font-heading text-[15px] font-semibold"
          />
        )
        : (
          <div className="group/title flex min-w-0 flex-1 items-center gap-1">
            <h2 className="min-w-0 truncate font-heading text-[17px] font-semibold">{title}</h2>
            <IconButton
              variant="ghost"
              size="icon-xs"
              label={t('conversationView.rename')}
              onClick={() => setRenaming(true)}
              className="shrink-0 opacity-0 transition-opacity group-hover/title:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
            >
              <Pencil />
            </IconButton>
          </div>
        )}
      {!compact && <ConversationNav conversationId={conversationId} active={section} openTasks={openTasks} />}
      {focus !== null && (
        <button
          type="button"
          aria-label={t('conversationView.focusShowEveryone', { label: focusedLabel })}
          onClick={() => setFocus(null)}
          style={{ '--c': agentIdentity(focus).color } as CSSProperties}
          className="inline-flex items-center gap-2 rounded-full bg-[color-mix(in_oklab,var(--c)_18%,transparent)] py-[5px] pr-[11px] pl-1.5 text-[13px] whitespace-nowrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <AgentMark role={focus} size="sm" className="size-5" />
          {t('conversationView.focusOnly', { label: focusedLabel })}
          <span aria-hidden>×</span>
        </button>
      )}
    </div>
  );
  const panes = (
    <>
      <div hidden={!chatShown} className="flex min-h-0 flex-1 flex-col">
        {entries.length === 0 && !running && view.loaded
          ? <div className="min-h-0 flex-1"><TeamIntro onPick={draftMessage} /></div>
          : (
            <AnswerInputProvider conversationId={conversationId} questionIds={questionIds} onAnswer={handleAnswer}>
              <FeedList
                ref={feed}
                entries={entries}
                earlier={earlier}
                team={team}
                draft={view.draft}
                running={running}
                stateAfter={view.stateAfter}
                focus={focus}
                onFocus={toggleFocus}
                onHover={setHovered}
                onAnswer={handleAnswer}
                onRetryNow={handleRetryNow}
                onStopRetrying={handleStopRetrying}
              />
            </AnswerInputProvider>
          )}
        {held && <HeldMessageNotice message={held} />}
        <Composer
          key={`${conversationId}:${suggestion.nonce}`}
          conversationId={conversationId}
          initialText={suggestion.text}
          disabled={status !== 'open' || !view.configured}
          running={running}
          onSend={(text, attachments) => connection.send({
            type: 'message.send',
            conversationId,
            text,
            ...(attachments.length > 0 && { attachments: [...attachments] }),
          })}
          onStop={() => connection.send({ type: 'turn.cancel', conversationId })}
        />
      </div>
      {pane.kind === 'board' && <div className="min-h-0 flex-1"><ArtifactBoard conversationId={conversationId} /></div>}
      {pane.kind === 'artifact' && <div className="min-h-0 flex-1"><ArtifactPane conversationId={conversationId} artifactId={pane.artifactId} /></div>}
    </>
  );
  const preview = (
    <PreviewPanel
      id={PREVIEW_PANEL_ID}
      conversationId={conversationId}
      projects={projects}
      tasks={previewTasks}
      defaultProject={defaultPreviewProject}
      active={previewVisible}
      onDraft={draftFromPreview}
    />
  );
  const squad = <SquadPanel members={team} profiles={view.profiles} focus={focus} highlight={hovered} delivery={delivery} onSelect={selectStation} onContinue={handleContinue} onSettings={() => setSettingsRequested(true)} />;

  // Opening a panel the window cannot hold beside the other closes the other.
  const togglePreview = () => {
    setPreviewOpen(!previewDocked);
    if (!previewDocked && bothTight) {
      setPanelOpen(false);
    }
  };
  const toggleSquad = () => {
    setPanelOpen(!squadDocked);
    if (!squadDocked && bothTight) {
      setPreviewOpen(false);
    }
  };

  return (
    <div className="h-full">
      {!compact && (
        <HeaderActions>
          <IconButton
            variant="ghost"
            label={previewDocked ? t('conversationView.hidePreview') : t('conversationView.showPreview')}
            aria-expanded={previewDocked}
            aria-controls={PREVIEW_PANEL_ID}
            disabled={previewTight}
            onClick={togglePreview}
          >
            <MonitorPlay />
          </IconButton>
          <IconButton
            variant="ghost"
            label={squadDocked ? t('conversationView.hideSquad') : attention ? t('conversationView.showSquadWithStatus', { status: tallyText }) : t('conversationView.showSquad')}
            aria-expanded={squadDocked}
            aria-controls={SQUAD_PANEL_ID}
            className="relative"
            disabled={squadTight}
            onClick={toggleSquad}
          >
            {squadDocked ? <PanelRightClose /> : <PanelRightOpen />}
            {!squadDocked && attention && (
              <span aria-hidden className="absolute top-1 right-1 size-2 rounded-full bg-attention motion-safe:animate-pulse" />
            )}
          </IconButton>
        </HeaderActions>
      )}
      <div className={cn('flex h-full', compact && 'min-w-0 flex-col')}>
        <div
          className={cn('flex min-w-0 flex-col', compact ? (previewVisible || squadPane ? 'shrink-0' : 'min-h-0 flex-1') : 'h-full flex-1')}
          style={compact ? undefined : { minWidth: CHAT_MIN_WIDTH }}
        >
          {header}
          {compact && (
            <div className="border-b px-3 py-2">
              <ConversationNav
                conversationId={conversationId}
                active={section}
                openTasks={openTasks}
                preview
                squad={{ working: tally.working, attention, description: tallyText || undefined }}
                fill
              />
            </div>
          )}
          {panes}
        </div>
        {previewMounted && (
          <div
            hidden={!previewVisible}
            className={compact ? 'flex min-h-0 flex-1' : 'flex shrink-0 border-l'}
            style={compact ? undefined : { width: PREVIEW_PANEL_WIDTH }}
          >
            {preview}
          </div>
        )}
        <aside
          id={SQUAD_PANEL_ID}
          hidden={compact ? !squadPane : !squadDocked}
          className={compact ? 'min-h-0 flex-1' : 'shrink-0 border-l'}
          style={compact ? undefined : { width: SQUAD_PANEL_WIDTH }}
        >
          {squad}
        </aside>
      </div>
      <SettingsSheet conversationId={conversationId} open={settingsRequested || needsSettings} onOpenChange={handleSettingsOpenChange} />
    </div>
  );
}
