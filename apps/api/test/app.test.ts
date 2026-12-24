import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ChatEvent } from '@validador/shared';
import { createApp } from '../src/app';
import { loadConfig } from '../src/config';
import { createRepository, type Repository } from '../src/lib/db';
import type { LeadNotification } from '../src/lib/notify';
import { createMockProvider } from '../src/llm/mock';

const parseSse = (body: string): ChatEvent[] =>
  body
    .split('\n')
    .filter((line) => line.startsWith('data: '))
    .map((line) => JSON.parse(line.slice(6)) as ChatEvent);

describe('API', () => {
  let repo: Repository;
  let notifications: LeadNotification[];
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    repo = createRepository(':memory:');
    notifications = [];
    const config = loadConfig({ LLM_MODE: 'mock', MAX_TURNS_PER_CONVERSATION: '2', WEB_DIST_PATH: './no-existe' });
    app = createApp({
      config,
      repo,
      llm: createMockProvider(0),
      notify: async (n) => {
        notifications.push(n);
        return true;
      },
    });
  });

  afterEach(() => repo.close());

  const chat = async (message: string, conversationId?: string) => {
    const res = await app.request('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, conversationId }),
    });
    return { res, events: res.headers.get('content-type')?.includes('text/event-stream') ? parseSse(await res.text()) : [] };
  };

  it('streams a panel turn and persists it', async () => {
    const { res, events } = await chat('Quiero una app para agendar citas en mi barbería');
    expect(res.status).toBe(200);

    const types = events.map((e) => e.type);
    expect(types[0]).toBe('conversation');
    expect(types).toContain('routing');
    expect(types.at(-1)).toBe('done');

    const ended = events.filter((e) => e.type === 'agent_end');
    expect(ended.map((e) => e.message.agent)).toEqual(['moderador', 'negocio']);

    const conversationId = (events[0] as Extract<ChatEvent, { type: 'conversation' }>).conversationId;
    const state = await (await app.request(`/api/conversations/${conversationId}`)).json();
    expect(state.messages).toHaveLength(3);
    expect(state.turnsLeft).toBe(1);
  });

  it('rejects empty messages and unknown conversations', async () => {
    expect((await chat('   ')).res.status).toBe(400);
    expect((await chat('hola', crypto.randomUUID())).res.status).toBe(404);
  });

  it('enforces the per-conversation turn limit', async () => {
    const first = await chat('Idea de marketplace');
    const id = (first.events[0] as Extract<ChatEvent, { type: 'conversation' }>).conversationId;
    expect((await chat('¿Cuánto costaría?', id)).res.status).toBe(200);
    expect((await chat('¿Y en cuánto tiempo?', id)).res.status).toBe(429);
  });

  it('requires a brief before accepting a lead, then notifies once', async () => {
    const { events } = await chat('Quiero un asistente de IA para mi tienda');
    const id = (events[0] as Extract<ChatEvent, { type: 'conversation' }>).conversationId;
    const lead = { name: 'Ana López', email: 'ana@example.com', consent: true };
    const postLead = () =>
      app.request(`/api/conversations/${id}/lead`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(lead),
      });

    expect((await postLead()).status).toBe(409);

    const briefRes = await app.request(`/api/conversations/${id}/brief`, { method: 'POST' });
    expect(briefRes.status).toBe(200);
    expect((await briefRes.json()).brief.budget.currency).toBe('MXN');

    expect((await postLead()).status).toBe(200);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]?.lead.email).toBe('ana@example.com');
    expect((await postLead()).status).toBe(409);
  });

  it('enforces the global daily message cap across clients', async () => {
    const limited = createApp({
      config: loadConfig({ LLM_MODE: 'mock', MESSAGES_PER_DAY_TOTAL: '1', WEB_DIST_PATH: './no-existe' }),
      repo,
      llm: createMockProvider(0),
      notify: async () => true,
    });
    const send = () =>
      limited.request('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Una idea' }),
      });
    const first = await send();
    expect(first.status).toBe(200);
    await first.text();
    expect((await send()).status).toBe(429);
  });

  it('counts brief generations against the global daily cap', async () => {
    const limited = createApp({
      config: loadConfig({ LLM_MODE: 'mock', MESSAGES_PER_DAY_TOTAL: '2', WEB_DIST_PATH: './no-existe' }),
      repo,
      llm: createMockProvider(0),
      notify: async () => true,
    });
    const send = (conversationId?: string) =>
      limited.request('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Una idea', conversationId }),
      });
    const first = await send();
    const id = (parseSse(await first.text())[0] as Extract<ChatEvent, { type: 'conversation' }>).conversationId;
    const brief = () => limited.request(`/api/conversations/${id}/brief`, { method: 'POST' });

    expect((await brief()).status).toBe(200);
    expect((await send(id)).status).toBe(429);
    expect((await brief()).status).toBe(200);
  });

  it('keeps per-IP limits across restarts', async () => {
    const start = () =>
      createApp({
        config: loadConfig({ LLM_MODE: 'mock', CONVERSATIONS_PER_DAY_PER_IP: '1', WEB_DIST_PATH: './no-existe' }),
        repo,
        llm: createMockProvider(0),
        notify: async () => true,
      });
    const send = async (instance: ReturnType<typeof createApp>) => {
      const res = await instance.request('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Una idea' }),
      });
      await res.text();
      return res.status;
    };
    expect(await send(start())).toBe(200);
    expect(await send(start())).toBe(429);
  });

  it('requires a valid captcha token only to start a conversation', async () => {
    const guarded = createApp({
      config: loadConfig({ LLM_MODE: 'mock', TURNSTILE_SITE_KEY: 'sitio', TURNSTILE_SECRET_KEY: 'secreto', WEB_DIST_PATH: './no-existe' }),
      repo,
      llm: createMockProvider(0),
      notify: async () => true,
      verifyCaptcha: async (token) => token === 'bueno',
    });
    const send = (body: Record<string, unknown>) =>
      guarded.request('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Una idea', ...body }),
      });

    expect(await (await guarded.request('/api/config')).json()).toEqual({ turnstileSiteKey: 'sitio' });
    expect((await send({})).status).toBe(403);
    expect((await send({ captchaToken: 'malo' })).status).toBe(403);

    const started = await send({ captchaToken: 'bueno' });
    expect(started.status).toBe(200);
    const id = (parseSse(await started.text())[0] as Extract<ChatEvent, { type: 'conversation' }>).conversationId;
    expect((await send({ conversationId: id })).status).toBe(200);
  });

  it('reports no captcha when it is not configured', async () => {
    expect(await (await app.request('/api/config')).json()).toEqual({ turnstileSiteKey: null });
  });

  it('limits by the configured client IP header, ignoring a forged X-Forwarded-For', async () => {
    const limited = createApp({
      config: loadConfig({
        LLM_MODE: 'mock',
        TRUST_PROXY: 'true',
        CLIENT_IP_HEADER: 'fly-client-ip',
        CONVERSATIONS_PER_DAY_PER_IP: '1',
        WEB_DIST_PATH: './no-existe',
      }),
      repo,
      llm: createMockProvider(0),
      notify: async () => true,
    });
    const send = async (realIp: string, forged: string) => {
      const res = await limited.request('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Fly-Client-IP': realIp, 'X-Forwarded-For': forged },
        body: JSON.stringify({ message: 'Una idea' }),
      });
      await res.text();
      return res.status;
    };
    expect(await send('203.0.113.1', '1.1.1.1')).toBe(200);
    expect(await send('203.0.113.1', '2.2.2.2')).toBe(429);
    expect(await send('203.0.113.2', '1.1.1.1')).toBe(200);
  });

  it('hides admin routes when no token is configured', async () => {
    expect((await app.request('/api/admin/leads')).status).toBe(404);
  });
});
