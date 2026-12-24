import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { AgentId, ChatEvent, ChatMessage, ConversationState } from '@validador/shared';
import { ApiError, getConversation, streamChat } from './api';

const STORAGE_KEY = 'validador:conversation';

export interface Draft {
  agent: AgentId;
  text: string;
}

export type Phase = 'restoring' | 'idle' | 'routing' | 'streaming';

export interface ChatState {
  conversationId: string | null;
  messages: ChatMessage[];
  drafts: Draft[];
  phase: Phase;
  readyForBrief: boolean;
  turnsLeft: number | null;
  hasLead: boolean;
  error: string | null;
  /** The last message the server did not accept, so the composer can offer it again. */
  unsent: string;
}

type Action =
  | { type: 'restoring' }
  | { type: 'restored'; state: ConversationState | null }
  | { type: 'signedOut' }
  | { type: 'send'; message: ChatMessage }
  | { type: 'event'; event: ChatEvent }
  | { type: 'failed'; error: string | null; unsent: string }
  | { type: 'finished' }
  | { type: 'leadSent' }
  | { type: 'reset' };

const initialState: ChatState = {
  conversationId: null,
  messages: [],
  drafts: [],
  phase: 'restoring',
  readyForBrief: false,
  turnsLeft: null,
  hasLead: false,
  error: null,
  unsent: '',
};

const applyEvent = (state: ChatState, event: ChatEvent): ChatState => {
  switch (event.type) {
    case 'conversation':
      return { ...state, conversationId: event.conversationId };
    case 'user_message':
      return { ...state, messages: [...state.messages.filter((m) => m.id >= 0), event.message] };
    case 'routing':
      return { ...state, phase: 'routing' };
    case 'agent_start':
      return { ...state, phase: 'streaming', drafts: [...state.drafts, { agent: event.agent, text: '' }] };
    case 'delta':
      return {
        ...state,
        drafts: state.drafts.map((d) => (d.agent === event.agent ? { ...d, text: d.text + event.text } : d)),
      };
    case 'agent_end':
      return {
        ...state,
        drafts: state.drafts.filter((d) => d.agent !== event.message.agent),
        messages: [...state.messages, event.message],
      };
    case 'status':
      return { ...state, readyForBrief: event.readyForBrief, turnsLeft: event.turnsLeft };
    case 'error':
      return { ...state, error: event.message };
    case 'done':
      return { ...state, phase: 'idle', drafts: [] };
  }
};

const reducer = (state: ChatState, action: Action): ChatState => {
  switch (action.type) {
    case 'restoring':
      return { ...state, phase: 'restoring', drafts: [] };
    case 'signedOut':
      // What is on screen stays there while the visitor signs in again.
      return state.phase === 'restoring' ? { ...state, phase: 'idle' } : state;
    case 'restored':
      return action.state
        ? {
            ...initialState,
            unsent: state.unsent,
            phase: 'idle',
            conversationId: action.state.id,
            messages: action.state.messages,
            readyForBrief: action.state.readyForBrief,
            turnsLeft: action.state.turnsLeft,
            hasLead: action.state.hasLead,
          }
        : { ...initialState, unsent: state.unsent, phase: 'idle' };
    case 'send':
      return { ...state, error: null, unsent: '', phase: 'routing', messages: [...state.messages, action.message] };
    case 'event':
      return applyEvent(state, action.event);
    case 'failed':
      return {
        ...state,
        error: action.error,
        unsent: action.unsent,
        phase: 'idle',
        drafts: [],
        messages: state.messages.filter((m) => m.id >= 0),
      };
    case 'finished':
      return { ...state, phase: 'idle', drafts: [] };
    case 'leadSent':
      return { ...state, hasLead: true };
    case 'reset':
      return { ...initialState, phase: 'idle' };
  }
};

const readStoredId = () => {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
};

const storeId = (id: string | null) => {
  try {
    if (id) localStorage.setItem(STORAGE_KEY, id);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Without storage the conversation simply isn't restored after a reload.
  }
};

/**
 * @param account Who is signed in: their email, `null` for nobody, `undefined` while that is still unknown.
 * @param onStartAttempt Called once the server has accepted or refused a new conversation: either way
 *   the account's quota may have changed.
 */
export const useChat = (account: string | null | undefined, onStartAttempt: () => void) => {
  const [state, dispatch] = useReducer(reducer, initialState);
  const abortRef = useRef<AbortController | null>(null);

  // Conversations belong to an account, so the saved one is loaded again whenever the account changes.
  useEffect(() => {
    if (account === undefined) return;
    if (account === null) {
      dispatch({ type: 'signedOut' });
      return;
    }
    const id = readStoredId();
    if (!id) {
      dispatch({ type: 'restored', state: null });
      return;
    }
    let cancelled = false;
    dispatch({ type: 'restoring' });
    getConversation(id)
      .then((conversation) => {
        if (!cancelled) dispatch({ type: 'restored', state: conversation });
      })
      .catch((error) => {
        // Only forget a conversation the server says is not this account's; an expired session or a
        // network failure must not lose it.
        if (error instanceof ApiError && error.status === 404) storeId(null);
        if (!cancelled) dispatch({ type: 'restored', state: null });
      });
    return () => {
      cancelled = true;
    };
  }, [account]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || state.phase !== 'idle') return;

      const starting = !state.conversationId;
      const controller = new AbortController();
      abortRef.current = controller;
      dispatch({
        type: 'send',
        message: { id: -Date.now(), role: 'user', agent: null, content: message, createdAt: new Date().toISOString() },
      });

      try {
        await streamChat(
          { conversationId: state.conversationId ?? undefined, message },
          (event) => {
            if (event.type === 'conversation') {
              storeId(event.conversationId);
              if (starting) onStartAttempt();
            }
            dispatch({ type: 'event', event });
          },
          controller.signal,
        );
        dispatch({ type: 'finished' });
      } catch (error) {
        if (controller.signal.aborted) return;
        // An expired session is explained by the sign-in prompt, not by an error message.
        const expired = error instanceof ApiError && error.status === 401;
        if (starting && !expired) onStartAttempt();
        dispatch({
          type: 'failed',
          error: expired ? null : error instanceof Error ? error.message : 'Ocurrió un error inesperado.',
          // Offer the text again only if the server never took it; after that it is part of the conversation.
          unsent: error instanceof ApiError ? message : '',
        });
      }
    },
    [state.conversationId, state.phase, onStartAttempt],
  );

  /** Clears the screen. The saved conversation is forgotten too unless `keepSaved` is set (signing out). */
  const reset = useCallback((keepSaved = false) => {
    abortRef.current?.abort();
    if (!keepSaved) storeId(null);
    dispatch({ type: 'reset' });
  }, []);

  const markLeadSent = useCallback(() => dispatch({ type: 'leadSent' }), []);

  return { state, send, reset, markLeadSent };
};
