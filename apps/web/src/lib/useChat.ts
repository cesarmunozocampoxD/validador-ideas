import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { AgentId, ChatEvent, ChatMessage, ConversationState } from '@validador/shared';
import { getConversation, streamChat } from './api';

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
}

type Action =
  | { type: 'restored'; state: ConversationState | null }
  | { type: 'send'; message: ChatMessage }
  | { type: 'event'; event: ChatEvent }
  | { type: 'failed'; error: string }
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
    case 'restored':
      return action.state
        ? {
            ...initialState,
            phase: 'idle',
            conversationId: action.state.id,
            messages: action.state.messages,
            readyForBrief: action.state.readyForBrief,
            turnsLeft: action.state.turnsLeft,
            hasLead: action.state.hasLead,
          }
        : { ...initialState, phase: 'idle' };
    case 'send':
      return { ...state, error: null, phase: 'routing', messages: [...state.messages, action.message] };
    case 'event':
      return applyEvent(state, action.event);
    case 'failed':
      return { ...state, error: action.error, phase: 'idle', drafts: [], messages: state.messages.filter((m) => m.id >= 0) };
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

export const useChat = () => {
  const [state, dispatch] = useReducer(reducer, initialState);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const id = readStoredId();
    if (!id) {
      dispatch({ type: 'restored', state: null });
      return;
    }
    getConversation(id)
      .then((conversation) => dispatch({ type: 'restored', state: conversation }))
      .catch(() => {
        storeId(null);
        dispatch({ type: 'restored', state: null });
      });
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  const send = useCallback(
    async (text: string, captchaToken?: string) => {
      const message = text.trim();
      if (!message || state.phase !== 'idle') return;

      const controller = new AbortController();
      abortRef.current = controller;
      dispatch({
        type: 'send',
        message: { id: -Date.now(), role: 'user', agent: null, content: message, createdAt: new Date().toISOString() },
      });

      try {
        await streamChat(
          { conversationId: state.conversationId ?? undefined, message, captchaToken },
          (event) => {
            if (event.type === 'conversation') storeId(event.conversationId);
            dispatch({ type: 'event', event });
          },
          controller.signal,
        );
        dispatch({ type: 'finished' });
      } catch (error) {
        if (controller.signal.aborted) return;
        dispatch({ type: 'failed', error: error instanceof Error ? error.message : 'Ocurrió un error inesperado.' });
      }
    },
    [state.conversationId, state.phase],
  );

  const reset = useCallback(() => {
    abortRef.current?.abort();
    storeId(null);
    dispatch({ type: 'reset' });
  }, []);

  const markLeadSent = useCallback(() => dispatch({ type: 'leadSent' }), []);

  return { state, send, reset, markLeadSent };
};
