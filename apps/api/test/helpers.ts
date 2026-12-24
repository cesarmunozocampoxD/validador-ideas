import type { ChatEvent } from '@validador/shared';
import { createApp } from '../src/app';
import { loadConfig } from '../src/config';
import type { Repository } from '../src/lib/db';
import type { GoogleProfile, GoogleTokenVerifier } from '../src/lib/google';
import { createMockProvider } from '../src/llm/mock';

export type App = ReturnType<typeof createApp>;

export const ANA: GoogleProfile = { sub: 'google-ana', email: 'ana@example.com', name: 'Ana López' };
export const BETO: GoogleProfile = { sub: 'google-beto', email: 'beto@example.com', name: 'Beto Ruiz' };

// Stand-in for Google: the "ID token" is the key of the account it belongs to; anything else is rejected.
const ACCOUNTS: Record<string, GoogleProfile> = { 'token-ana': ANA, 'token-beto': BETO };
export const verifyGoogleToken: GoogleTokenVerifier = async (idToken) => ACCOUNTS[idToken] ?? null;

// One secret for every test app, so a cookie stays valid across apps that share a database (a "restart").
const SESSION_SECRET = 'secreto-de-pruebas-de-al-menos-32-caracteres';

export const createTestApp = (
  repo: Repository,
  env: Record<string, string> = {},
  deps: Partial<Parameters<typeof createApp>[0]> = {},
): App =>
  createApp({
    config: loadConfig({ LLM_MODE: 'mock', WEB_DIST_PATH: './no-existe', SESSION_SECRET, ...env }),
    repo,
    llm: createMockProvider(0),
    notify: async () => true,
    verifyGoogleToken,
    ...deps,
  });

export const post = (body?: unknown, cookie?: string): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
});

/** Signs in and returns the session cookie as a `Cookie` header value. */
export const signIn = async (app: App, credential = 'token-ana'): Promise<string> => {
  const res = await app.request('/api/auth/google', post({ credential }));
  if (!res.ok) throw new Error(`Sign-in failed with ${res.status}`);
  return res.headers.get('set-cookie')!.split(';')[0]!;
};

const parseSse = (body: string): ChatEvent[] =>
  body
    .split('\n')
    .filter((line) => line.startsWith('data: '))
    .map((line) => JSON.parse(line.slice(6)) as ChatEvent);

/** Sends one chat message and reads the whole answer; `conversationId` is set once the panel accepted it. */
export const chat = async (app: App, cookie: string | undefined, message: string, conversationId?: string) => {
  const res = await app.request('/api/chat', post({ message, conversationId }, cookie));
  const events = res.headers.get('content-type')?.includes('text/event-stream') ? parseSse(await res.text()) : [];
  const started = events.find((e) => e.type === 'conversation');
  return { res, events, conversationId: started?.conversationId ?? '' };
};
