import type { Brief, ChatEvent, ChatRequest, ConversationState, LeadInput, PublicConfig } from '@validador/shared';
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
  if (!res.ok) throw new ApiError(body.error ?? 'Ocurrió un error inesperado.', res.status);
  return body;
};

export const getPublicConfig = () => request<PublicConfig>('/api/config');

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
    throw new ApiError(body.error ?? 'Ocurrió un error inesperado.', res.status);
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
