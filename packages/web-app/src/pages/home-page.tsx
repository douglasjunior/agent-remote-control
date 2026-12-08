import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';

import { AgentMark } from '../components/agent/agent-mark.js';
import { useAppOutlet } from '../components/app-outlet-context.js';
import { homeFocusRequest, homeFocusText, type HomeFocusState } from '../components/home/home-paths.js';
import { RecentConversations } from '../components/home/recent-conversations.js';
import { CUSTOM_SQUAD, resolveSquad } from '../components/home/squad-choice.js';
import { SquadPicker } from '../components/home/squad-picker.js';
import { PromptInput } from '../components/prompt-input/prompt-input.js';
import { usePromptInput } from '../components/prompt-input/use-prompt-input.js';
import { useSquads } from '../components/squads/use-squads.js';
import { useConnection } from '../connection/connection-context.js';
import { useConversations } from '../conversations/conversations-context.js';


/**
 * What `/` shows: a composer that starts a conversation with its first message, the squad that will run it and the
 * conversations to go back to.
 */
export function HomePage() {
  const { t } = useTranslation('access');
  const { status } = useConnection();
  const { sendInNewConversation, createDraftConversation, discardDraftConversation } = useConversations();
  const { conversationListVisible, showConversations } = useAppOutlet();
  const location = useLocation();
  const squads = useSquads();
  const [choice, setChoice] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [seenStatus, setSeenStatus] = useState(status);
  // A connection that drops may lose the answer to the creation, so the composer must not stay locked.
  if (status !== seenStatus) {
    setSeenStatus(status);
    if (status !== 'open') {
      setStarting(false);
    }
  }
  /** The conversation made for the first attachment, which the first message is sent in. */
  const draft = useRef<Promise<string> | null>(null);
  const attachmentsConversation = useCallback(() => {
    draft.current ??= createDraftConversation().catch((error: unknown) => {
      draft.current = null;
      throw error;
    });
    return draft.current;
  }, [createDraftConversation]);
  const abandonDraft = useCallback(() => {
    const pending = draft.current;
    draft.current = null;
    void pending?.then(discardDraftConversation, () => undefined);
  }, [discardDraftConversation]);
  const squadId = squads === null ? CUSTOM_SQUAD : resolveSquad(squads, choice);
  const input = usePromptInput({
    conversationId: null,
    createConversation: attachmentsConversation,
    disabled: status !== 'open' || starting,
    onSubmit: (text, attachments) => {
      setStarting(true);
      const pending = draft.current;
      draft.current = null;
      const send = (conversationId?: string) => sendInNewConversation({
        text,
        ...(attachments.length > 0 && { attachments }),
        ...(squadId !== CUSTOM_SQUAD && { squadId }),
        ...(conversationId !== undefined && { conversationId }),
      });
      if (pending) {
        void pending.then(send);
      } else {
        send();
      }
    },
  });
  const attached = input.attachments.items.length;
  // Without attachments or a message the draft has no reason to exist, whether the files were removed or the page was left.
  useEffect(() => {
    if (attached === 0) {
      abandonDraft();
    }
  }, [attached, abandonDraft]);
  useEffect(() => abandonDraft, [abandonDraft]);
  const focusRequest = homeFocusRequest(location.state);
  const focusText = homeFocusText(location.state);
  const { focus, setText } = input;
  const navigate = useNavigate();

  useEffect(() => {
    if (focusRequest === null) {
      return;
    }
    if (focusText !== null) {
      setText(focusText);
      // The text is handed over once, so a reload of this entry keeps what the person wrote since.
      void navigate(location.pathname, { replace: true, state: { focusComposer: focusRequest } satisfies HomeFocusState });
    }
    focus();
  }, [focusRequest, focusText, focus, setText, navigate, location.pathname]);


  return (
    <div className="@container flex h-full overflow-y-auto">
      <div className="m-auto flex w-full max-w-[680px] flex-col gap-8 px-4 py-8 motion-safe:animate-in motion-safe:duration-500 motion-safe:fade-in motion-safe:slide-in-from-bottom-2">
        <div className="flex flex-col items-center gap-3 text-center">
          <span aria-hidden><AgentMark role="CEO" size="lg" /></span>
          <h2 className="font-heading text-2xl font-semibold tracking-tight @md:text-3xl">{t('home.heading')}</h2>
        </div>
        <div className="flex flex-col gap-2">
          <div className="rounded-xl shadow-sm">
            <PromptInput
              input={input}
              layout="inline"
              label={t('home.messageLabel')}
              placeholder={t('home.placeholder')}
              submitLabel={t('home.startConversation')}
              fieldClassName="min-h-16"
            />
          </div>
          {squads !== null && squads.length > 0 && <SquadPicker squads={squads} value={squadId} onChange={setChoice} />}
        </div>
        <RecentConversations onSeeAll={conversationListVisible ? undefined : showConversations} />
      </div>
    </div>
  );
}
