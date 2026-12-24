import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config';
import { createRepository, type Repository } from '../src/lib/db';
import { SESSION_TTL_MS } from '../src/lib/session';
import { createMockProvider } from '../src/llm/mock';
import { ANA, chat, createTestApp, post, signIn, type App } from './helpers';

describe('sign-in with Google', () => {
  let repo: Repository;
  let app: App;

  beforeEach(() => {
    repo = createRepository(':memory:');
    app = createTestApp(repo);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    repo.close();
  });

  it('answers 401 without a session and never reaches the model', async () => {
    const llm = createMockProvider(0);
    const calls = [vi.spyOn(llm, 'route'), vi.spyOn(llm, 'streamAgent'), vi.spyOn(llm, 'generateBrief')];
    const guarded = createTestApp(repo, {}, { llm });
    const { conversationId } = await chat(guarded, await signIn(guarded), 'Una idea');
    calls.forEach((spy) => spy.mockClear());

    expect((await chat(guarded, undefined, 'Otra idea')).res.status).toBe(401);
    expect((await chat(guarded, undefined, 'Sigo sin sesión', conversationId)).res.status).toBe(401);
    expect((await guarded.request(`/api/conversations/${conversationId}`)).status).toBe(401);
    expect((await guarded.request(`/api/conversations/${conversationId}/brief`, post())).status).toBe(401);
    expect((await guarded.request(`/api/conversations/${conversationId}/lead`, post({ name: 'Ana', email: ANA.email, consent: true }))).status).toBe(401);

    calls.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    expect(repo.getMessages(conversationId).filter((m) => m.role === 'user')).toHaveLength(1);
  });

  it('creates no session for a token Google does not vouch for', async () => {
    const res = await app.request('/api/auth/google', post({ credential: 'token-falso' }));
    expect(res.status).toBe(401);
    expect(res.headers.get('set-cookie')).toBeNull();
    expect((await app.request('/api/auth/google', post({}))).status).toBe(400);
  });

  it('answers 503 without a session when Google cannot be reached', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const offline = createTestApp(repo, {}, { verifyGoogleToken: () => Promise.reject(new Error('fetch failed')) });
    const res = await offline.request('/api/auth/google', post({ credential: 'token-ana' }));
    expect(res.status).toBe(503);
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('reports the session through /api/me and ends it on logout', async () => {
    const anonymous = await app.request('/api/me');
    expect(await anonymous.json()).toMatchObject({ user: null, demoLogin: false });
    expect(anonymous.headers.get('cache-control')).toBe('no-store');

    const cookie = await signIn(app);
    const me = await (await app.request('/api/me', { headers: { Cookie: cookie } })).json();
    expect(me.user).toEqual({ name: ANA.name, email: ANA.email });

    const logout = await app.request('/api/auth/logout', post(undefined, cookie));
    expect(logout.status).toBe(200);
    expect(logout.headers.get('set-cookie')).toMatch(/^validador_session=;.*Max-Age=0/);
  });

  it('keeps one account per Google user across sign-ins', async () => {
    const first = await chat(app, await signIn(app), 'Una idea');
    const again = await signIn(app);
    expect((await app.request(`/api/conversations/${first.conversationId}`, { headers: { Cookie: again } })).status).toBe(200);
  });

  it('sets an HttpOnly, SameSite=Lax cookie that is Secure outside localhost', async () => {
    const production = await app.request('https://validador-ideas.fly.dev/api/auth/google', post({ credential: 'token-ana' }));
    const cookie = production.headers.get('set-cookie')!;
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/');

    const local = await app.request('http://localhost:8787/api/auth/google', post({ credential: 'token-ana' }));
    expect(local.headers.get('set-cookie')).not.toContain('Secure');
  });

  it('rejects a cookie that was tampered with or signed with another secret', async () => {
    const cookie = await signIn(app);
    const [name, value] = cookie.split('=') as [string, string];
    const forged = `${name}=${value.replace(/^\d+/, '999')}`;
    expect((await chat(app, forged, 'Una idea')).res.status).toBe(401);

    const other = createTestApp(repo, { SESSION_SECRET: 'otro-secreto-de-al-menos-32-caracteres' });
    expect((await chat(other, cookie, 'Una idea')).res.status).toBe(401);
    expect((await chat(other, await signIn(other), 'Una idea')).res.status).toBe(200);
  });

  it('expires the session after its lifetime', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const cookie = await signIn(app);
    const me = async () => (await app.request('/api/me', { headers: { Cookie: cookie } })).json();
    vi.setSystemTime(Date.now() + SESSION_TTL_MS - 60_000);
    expect((await me()).user).not.toBeNull();
    vi.setSystemTime(Date.now() + 120_000);
    expect((await me()).user).toBeNull();
    expect((await chat(app, cookie, 'Una idea')).res.status).toBe(401);
  });

  it('refuses a sign-in posted by a form on another site', async () => {
    const res = await app.request('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain', Origin: 'https://otro-sitio.example', 'Sec-Fetch-Site': 'cross-site' },
      body: JSON.stringify({ credential: 'token-ana' }),
    });
    expect(res.status).toBe(403);
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('sends headers that let the Google popup work', async () => {
    const res = await app.request('/api/health');
    expect(res.headers.get('cross-origin-opener-policy')).toBe('same-origin-allow-popups');
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  });
});

describe('conversation ownership', () => {
  let repo: Repository;
  let app: App;

  beforeEach(() => {
    repo = createRepository(':memory:');
    app = createTestApp(repo);
  });

  afterEach(() => repo.close());

  it("hides one account's conversation from another", async () => {
    const ana = await signIn(app, 'token-ana');
    const beto = await signIn(app, 'token-beto');
    const { conversationId: id } = await chat(app, ana, 'Quiero un asistente de IA para mi tienda');
    expect((await app.request(`/api/conversations/${id}/brief`, post(undefined, ana))).status).toBe(200);

    expect((await app.request(`/api/conversations/${id}`, { headers: { Cookie: beto } })).status).toBe(404);
    expect((await app.request(`/api/conversations/${id}/brief`, post(undefined, beto))).status).toBe(404);
    expect((await app.request(`/api/conversations/${id}/lead`, post({ name: 'Beto Ruiz', email: 'beto@example.com', consent: true }, beto))).status).toBe(404);
    expect((await chat(app, beto, 'Me cuelo en esta conversación', id)).res.status).toBe(404);

    expect(repo.hasLead(id)).toBe(false);
    expect(repo.getMessages(id).filter((m) => m.role === 'user')).toHaveLength(1);
    expect((await app.request(`/api/conversations/${id}`, { headers: { Cookie: ana } })).status).toBe(200);
  });
});

describe('demo sign-in', () => {
  it('signs in a test account only in mock mode without a Google verifier', async () => {
    const repo = createRepository(':memory:');
    const demo = createTestApp(repo, {}, { verifyGoogleToken: null });
    expect(await (await demo.request('/api/me')).json()).toEqual({ user: null, quota: null, googleClientId: null, demoLogin: true });
    expect((await demo.request('/api/auth/google', post({ credential: 'token-ana' }))).status).toBe(404);

    const res = await demo.request('/api/auth/demo', post());
    expect(res.status).toBe(200);
    const cookie = res.headers.get('set-cookie')!.split(';')[0]!;
    expect((await chat(demo, cookie, 'Una idea')).res.status).toBe(200);

    const real = createTestApp(repo, { GOOGLE_CLIENT_ID: 'cliente.apps.googleusercontent.com' });
    expect(await (await real.request('/api/me')).json()).toMatchObject({ googleClientId: 'cliente.apps.googleusercontent.com', demoLogin: false });
    expect((await real.request('/api/auth/demo', post())).status).toBe(404);
    repo.close();
  });
});

describe('configuration', () => {
  it('refuses to run Claude without Google sign-in configured', () => {
    const complete = { LLM_MODE: 'anthropic', GOOGLE_CLIENT_ID: 'cliente.apps.googleusercontent.com', SESSION_SECRET: 'x'.repeat(32) };
    expect(loadConfig(complete).sessionSecret).toBe(complete.SESSION_SECRET);
    expect(() => loadConfig({ ...complete, GOOGLE_CLIENT_ID: '' })).toThrow(/GOOGLE_CLIENT_ID/);
    expect(() => loadConfig({ ...complete, SESSION_SECRET: '' })).toThrow(/SESSION_SECRET/);
    expect(() => loadConfig({ ...complete, SESSION_SECRET: 'corto' })).toThrow();
    expect(loadConfig({ LLM_MODE: 'mock' }).sessionSecret).toHaveLength(64);
  });
});

describe('database migration', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'validador-'));
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('upgrades a database created before accounts existed and keeps its conversations', async () => {
    const path = join(dir, 'validador.db');
    const legacy = new DatabaseSync(path);
    legacy.exec(`
      CREATE TABLE conversations (id TEXT PRIMARY KEY, client_hash TEXT NOT NULL, ready_for_brief INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id TEXT NOT NULL REFERENCES conversations(id), role TEXT NOT NULL, agent TEXT, content TEXT NOT NULL, created_at TEXT NOT NULL);
      INSERT INTO conversations VALUES ('conv-anonima', 'hash', 0, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
      INSERT INTO messages (conversation_id, role, content, created_at) VALUES ('conv-anonima', 'user', 'Idea anterior', '2026-01-01T00:00:00.000Z');
    `);
    legacy.close();

    let repo = createRepository(path);
    expect(repo.getConversation('conv-anonima')).toMatchObject({ userId: null });
    expect(repo.getMessages('conv-anonima')).toHaveLength(1);

    const app = createTestApp(repo);
    const cookie = await signIn(app);
    expect((await app.request('/api/conversations/conv-anonima', { headers: { Cookie: cookie } })).status).toBe(404);
    const { conversationId } = await chat(app, cookie, 'Una idea nueva');
    repo.close();

    // Opening it again must not run the migrations twice.
    repo = createRepository(path);
    expect(repo.getConversation(conversationId)?.userId).toEqual(expect.any(Number));
    repo.close();

    const db = new DatabaseSync(path);
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 2 });
    db.close();
  });
});
