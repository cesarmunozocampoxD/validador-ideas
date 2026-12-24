import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRepository, type Repository } from '../src/lib/db';
import type { LeadNotification } from '../src/lib/notify';
import { chat as chatWith, createTestApp, post, signIn, type App } from './helpers';

describe('API', () => {
  let repo: Repository;
  let notifications: LeadNotification[];
  let app: App;
  let cookie: string;

  beforeEach(async () => {
    repo = createRepository(':memory:');
    notifications = [];
    app = createTestApp(
      repo,
      { MAX_TURNS_PER_CONVERSATION: '2' },
      {
        notify: async (n) => {
          notifications.push(n);
          return true;
        },
      },
    );
    cookie = await signIn(app);
  });

  afterEach(() => repo.close());

  const chat = (message: string, conversationId?: string) => chatWith(app, cookie, message, conversationId);

  it('streams a panel turn and persists it', async () => {
    const { res, events, conversationId } = await chat('Quiero una app para agendar citas en mi barbería');
    expect(res.status).toBe(200);

    const types = events.map((e) => e.type);
    expect(types[0]).toBe('conversation');
    expect(types).toContain('routing');
    expect(types.at(-1)).toBe('done');

    const ended = events.filter((e) => e.type === 'agent_end');
    expect(ended.map((e) => e.message.agent)).toEqual(['moderador', 'negocio']);

    const state = await (await app.request(`/api/conversations/${conversationId}`, { headers: { Cookie: cookie } })).json();
    expect(state.messages).toHaveLength(3);
    expect(state.turnsLeft).toBe(1);
  });

  it('rejects empty messages and unknown conversations', async () => {
    expect((await chat('   ')).res.status).toBe(400);
    expect((await chat('hola', crypto.randomUUID())).res.status).toBe(404);
  });

  it('enforces the per-conversation turn limit', async () => {
    const { conversationId: id } = await chat('Idea de marketplace');
    expect((await chat('¿Cuánto costaría?', id)).res.status).toBe(200);
    expect((await chat('¿Y en cuánto tiempo?', id)).res.status).toBe(429);
  });

  it('requires a brief before accepting a lead, then notifies once', async () => {
    const { conversationId: id } = await chat('Quiero un asistente de IA para mi tienda');
    const lead = { name: 'Ana López', email: 'ana@example.com', consent: true };
    const postLead = () => app.request(`/api/conversations/${id}/lead`, post(lead, cookie));

    expect((await postLead()).status).toBe(409);

    const briefRes = await app.request(`/api/conversations/${id}/brief`, { method: 'POST', headers: { Cookie: cookie } });
    expect(briefRes.status).toBe(200);
    expect((await briefRes.json()).brief.budget.currency).toBe('MXN');

    expect((await postLead()).status).toBe(200);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]?.lead.email).toBe('ana@example.com');
    expect((await postLead()).status).toBe(409);
  });

  it('enforces the global daily message cap across clients', async () => {
    const limited = createTestApp(repo, { MESSAGES_PER_DAY_TOTAL: '1' });
    expect((await chatWith(limited, await signIn(limited, 'token-ana'), 'Una idea')).res.status).toBe(200);
    expect((await chatWith(limited, await signIn(limited, 'token-beto'), 'Una idea')).res.status).toBe(429);
  });

  it('limits by the configured client IP header, ignoring a forged X-Forwarded-For', async () => {
    const limited = createTestApp(repo, { TRUST_PROXY: 'true', CLIENT_IP_HEADER: 'fly-client-ip', CONVERSATIONS_PER_DAY_PER_IP: '1' });
    const session = await signIn(limited);
    const send = async (realIp: string, forged: string) => {
      const res = await limited.request('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: session, 'Fly-Client-IP': realIp, 'X-Forwarded-For': forged },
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
