import type { AgentId } from './agents';

export interface ChatMessage {
  id: number;
  role: 'user' | 'agent';
  agent: AgentId | null;
  content: string;
  createdAt: string;
}

export interface ConversationState {
  id: string;
  messages: ChatMessage[];
  readyForBrief: boolean;
  turnsLeft: number;
  hasLead: boolean;
}

/** Events the API streams (as SSE `data:` JSON) while the panel answers one message. */
export type ChatEvent =
  | { type: 'conversation'; conversationId: string }
  | { type: 'user_message'; message: ChatMessage }
  | { type: 'routing' }
  | { type: 'agent_start'; agent: AgentId }
  | { type: 'delta'; agent: AgentId; text: string }
  | { type: 'agent_end'; message: ChatMessage }
  | { type: 'status'; readyForBrief: boolean; turnsLeft: number }
  | { type: 'error'; message: string }
  | { type: 'done' };

export interface ChatRequest {
  conversationId?: string;
  message: string;
  /** Turnstile token; required to start a conversation when the API has the captcha enabled. */
  captchaToken?: string;
}

export interface PublicConfig {
  turnstileSiteKey: string | null;
}

export const LIMITS = {
  maxMessageChars: 2000,
} as const;
