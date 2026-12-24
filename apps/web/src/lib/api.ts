import type { Brief, ChatEvent, ChatRequest, ConversationState, LeadInput, SessionState } from '@validador/shared';
import { createSseParser } from './sse';

const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

let onUnauthorized = () => {};

/** Registers what to do when the API answers 401: the session the app counted on is gone. */
export const setUnauthorizedHandler = (handler: () => void) => {
  onUnauthorized = handler;
};

const errorFor = (status: number, message?: string) => {
  if (status === 401) onUnauthorized();
  return new ApiError(message ?? 'Ocurrió un error inesperado.', status);
};

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    });
  } catch {
    throw new ApiError('No pudimos conectar con el servidor. Revisa tu conexión.', 0);
  }
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw errorFor(res.status, body.error);
  return body;
};

export const getSession = () => request<SessionState>('/api/me');

export const signInWithGoogle = (credential: string) =>
  request<SessionState>('/api/auth/google', { method: 'POST', body: JSON.stringify({ credential }) });

export const signInWithDemoAccount = () => request<SessionState>('/api/auth/demo', { method: 'POST' });

export const signOut = () => request<{ ok: true }>('/api/auth/logout', { method: 'POST' });

export const getConversation = (id: string) => request<ConversationState>(`/api/conversations/${id}`);

export const generateBrief = (id: string) =>
  request<{ brief: Brief }>(`/api/conversations/${id}/brief`, { method: 'POST' }).then((r) => r.brief);

export const sendLead = (id: string, lead: LeadInput) =>
  request<{ ok: true }>(`/api/conversations/${id}/lead`, { method: 'POST', body: JSON.stringify(lead) });

export const streamChat = async (payload: ChatRequest, onEvent: (event: ChatEvent) => void, signal?: AbortSignal) => {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
  } catch {
    if (signal?.aborted) return;
    throw new ApiError('No pudimos conectar con el servidor. Revisa tu conexión.', 0);
  }
  if (!res.ok || !res.body) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw errorFor(res.status, body.error);
  }

  const parser = createSseParser((data) => onEvent(JSON.parse(data) as ChatEvent));
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parser.push(value);
  }
  parser.end();
};
