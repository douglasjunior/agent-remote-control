import type { Attachment } from '@agent-remote-control/protocol/attachment';
import {
  createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode,
} from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';

import { useConnection } from '../connection/connection-context.js';
import { i18n } from '../i18n/i18n.js';
import { serverText } from '../i18n/server-message.js';
import { randomId } from '../lib/random-id.js';

import {
  conversationsReducer, initialConversationsState, type ConversationsState,
} from './conversations-reducer.js';


/** The first message of a conversation created for it: sent to the CEO once the squad, when one is chosen, is applied, else once the conversation is configured. */
export type FirstMessage = {
  readonly text: string;
  readonly attachments?: readonly Attachment[];
  readonly squadId?: string;
  /** The conversation `createDraftConversation` made for the attachments, which takes the message. */
  readonly conversationId?: string;
};

type PendingStart = { readonly prompt: string } | { readonly message: FirstMessage } | { readonly draft: (conversationId: string) => void };

type ConversationsContextValue = {
  readonly state: ConversationsState;
  readonly createConversation: () => void;
  /** Opens a new conversation with `prompt` in its composer, for the user to finish and send. */
  readonly startConversation: (prompt: string) => void;
  /** Creates a conversation that stays on the page, for the attachments of a first message to upload to; rejects while the connection is not open. */
  readonly createDraftConversation: () => Promise<string>;
  /** Deletes a draft made by `createDraftConversation` that no message was sent to, with its uploads. */
  readonly discardDraftConversation: (conversationId: string) => void;
  /** Creates a draft conversation, which the server lists once the first message is sent (a message held back and then abandoned leaves it unlisted), or takes the one made by `createDraftConversation`, applies its squad, sends the message and opens it. */
  readonly sendInNewConversation: (message: FirstMessage) => void;
  /** The first messages not sent yet because their squad is not applied or their conversation is not configured, by conversation. */
  readonly heldMessages: ReadonlyMap<string, FirstMessage>;
  /** Gives a held first message back, as when the configuration is dismissed: it moves to `returnedMessages`. */
  readonly returnHeldMessage: (conversationId: string) => void;
  /** The first messages given back, by conversation, which the conversation's composer takes with `acknowledgeReturned`: the connection dropped or the configuration was dismissed. */
  readonly returnedMessages: ReadonlyMap<string, FirstMessage>;
  readonly acknowledgeReturned: (conversationId: string) => void;
  readonly renameConversation: (conversationId: string, title: string) => void;
  readonly archiveConversation: (conversationId: string, archived: boolean) => void;
};

const ConversationsContext = createContext<ConversationsContextValue | null>(null);

export function ConversationsProvider({ children }: { readonly children: ReactNode }) {
  const { connection, status } = useConnection();
  const navigate = useNavigate();
  const [state, dispatch] = useReducer(conversationsReducer, initialConversationsState);
  const pendingRequests = useRef(new Map<string, PendingStart>());
  /** First messages held back until the squad they ask for is applied: the commands of a connection run concurrently. */
  const awaitingSquad = useRef(new Map<string, FirstMessage>());
  /** First messages of conversations with no squad, held back until the user configures their agents: the server refuses a message before that. */
  const awaitingConfiguration = useRef(new Map<string, FirstMessage>());

  const [heldMessages, setHeldMessages] = useState<ReadonlyMap<string, FirstMessage>>(new Map());
  const [returnedMessages, setReturnedMessages] = useState<ReadonlyMap<string, FirstMessage>>(new Map());
  const syncHeld = useCallback(() => {
    setHeldMessages(new Map([...awaitingSquad.current, ...awaitingConfiguration.current]));
  }, []);

  /** Moves a held message to the returned ones, for its composer to take back. */
  const returnHeld = useCallback((conversationId: string) => {
    const message = awaitingSquad.current.get(conversationId) ?? awaitingConfiguration.current.get(conversationId);
    awaitingSquad.current.delete(conversationId);
    awaitingConfiguration.current.delete(conversationId);
    syncHeld();
    if (message) {
      setReturnedMessages(current => new Map(current).set(conversationId, message));
    }
  }, [syncHeld]);

  /** Holds the first message back until the squad it asks for is applied or, with none, the conversation is configured. */
  const begin = useCallback((id: string, message: FirstMessage) => {
    if (message.squadId === undefined) {
      awaitingConfiguration.current.set(id, message);
      connection.send({ type: 'profiles.get', conversationId: id });
    } else {
      awaitingSquad.current.set(id, message);
      connection.send({ type: 'squads.apply', conversationId: id, squadId: message.squadId });
    }
    syncHeld();
  }, [connection, syncHeld]);

  useEffect(() => {
    const sendMessage = (conversationId: string, { text, attachments }: FirstMessage) => {
      connection.send({
        type: 'message.send',
        conversationId,
        text,
        ...(attachments && attachments.length > 0 && { attachments: [...attachments] }),
      });
    };
    const release = (conversationId: string) => {
      const message = awaitingSquad.current.get(conversationId);
      if (message) {
        awaitingSquad.current.delete(conversationId);
        syncHeld();
        sendMessage(conversationId, message);
      }
    };

    return connection.onEvent((event) => {
      dispatch(event);
      if (event.type === 'conversation.created') {
        const start = pendingRequests.current.get(event.requestId);
        if (!start) {
          return;
        }
        pendingRequests.current.delete(event.requestId);
        const { id } = event.conversation;
        if ('draft' in start) {
          start.draft(id);
          return;
        }
        if ('message' in start) {
          begin(id, start.message);
        }
        void navigate(`/c/${id}`, 'prompt' in start && start.prompt ? { state: { prompt: start.prompt } } : undefined);
      } else if (event.type === 'profiles') {
        const configuring = awaitingConfiguration.current.get(event.conversationId);
        if (configuring && event.configured) {
          awaitingConfiguration.current.delete(event.conversationId);
          syncHeld();
          sendMessage(event.conversationId, configuring);
        }
        const waiting = awaitingSquad.current.get(event.conversationId);
        if (waiting && event.appliedSquad?.id === waiting.squadId) {
          release(event.conversationId);
        }
      } else if (event.type === 'error' && event.conversationId !== undefined && awaitingSquad.current.has(event.conversationId)) {
        toast.error(serverText(event.message, event));
        release(event.conversationId);
      }
    });
  }, [connection, navigate, begin, syncHeld]);

  // The answers to a held message's requests may have been lost with the connection, so the text goes back to its composer.
  useEffect(() => {
    if (status === 'open') {
      return;
    }
    for (const id of [...awaitingSquad.current.keys(), ...awaitingConfiguration.current.keys()]) {
      returnHeld(id);
    }
  }, [status, returnHeld]);

  const acknowledgeReturned = useCallback((conversationId: string) => {
    setReturnedMessages((current) => {
      const next = new Map(current);
      next.delete(conversationId);
      return next;
    });
  }, []);

  useEffect(() => {
    if (status === 'open') {
      connection.send({ type: 'conversation.list' });
    }
  }, [connection, status]);

  const startConversation = useCallback((prompt: string) => {
    const requestId = randomId();
    pendingRequests.current.set(requestId, { prompt });
    connection.send({ type: 'conversation.create', requestId });
  }, [connection]);

  const createDraftConversation = useCallback(() => new Promise<string>((resolve, reject) => {
    if (status !== 'open') {
      reject(new Error(i18n.t('connectionLost', { ns: 'feed' })));
      return;
    }
    const requestId = randomId();
    pendingRequests.current.set(requestId, { draft: resolve });
    connection.send({ type: 'conversation.create', requestId, draft: true });
  }), [connection, status]);

  const discardDraftConversation = useCallback((conversationId: string) => {
    connection.send({ type: 'conversation.discard', conversationId });
  }, [connection]);

  const sendInNewConversation = useCallback((message: FirstMessage) => {
    if (message.conversationId !== undefined) {
      begin(message.conversationId, message);
      void navigate(`/c/${message.conversationId}`);
      return;
    }
    const requestId = randomId();
    pendingRequests.current.set(requestId, { message });
    connection.send({ type: 'conversation.create', requestId, draft: true });
  }, [connection, navigate, begin]);

  const createConversation = useCallback(() => startConversation(''), [startConversation]);

  const renameConversation = useCallback((conversationId: string, title: string) => {
    connection.send({ type: 'conversation.rename', conversationId, title });
  }, [connection]);

  const archiveConversation = useCallback((conversationId: string, archived: boolean) => {
    connection.send({ type: 'conversation.archive', conversationId, archived });
  }, [connection]);

  const value = useMemo(
    () => ({ state, createConversation, startConversation, createDraftConversation, discardDraftConversation, sendInNewConversation, heldMessages, returnHeldMessage: returnHeld, returnedMessages, acknowledgeReturned, renameConversation, archiveConversation }),
    [state, createConversation, startConversation, createDraftConversation, discardDraftConversation, sendInNewConversation, heldMessages, returnHeld, returnedMessages, acknowledgeReturned, renameConversation, archiveConversation],
  );
  return <ConversationsContext.Provider value={value}>{children}</ConversationsContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useConversations(): ConversationsContextValue {
  const value = useContext(ConversationsContext);
  if (!value) {
    throw new Error('useConversations must be used inside ConversationsProvider');
  }
  return value;
}
