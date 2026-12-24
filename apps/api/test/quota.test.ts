import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRepository, type Repository } from '../src/lib/db';
import { createMockProvider } from '../src/llm/mock';
import { chat, createTestApp, signIn, type App } from './helpers';

const HOUR = 60 * 60 * 1000;

describe('conversations per account', () => {
  let repo: Repository;
  let app: App;
  let ana: string;

  const quota = async (target: App, cookie: string) => (await (await target.request('/api/me', { headers: { Cookie: cookie } })).json()).quota;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-10T15:00:00.000Z') });
    repo = createRepository(':memory:');
    app = createTestApp(repo);
    ana = await signIn(app);
  });

  afterEach(() => {
    vi.useRealTimers();
    repo.close();
  });

  it('allows two conversations a day and says when the third can start', async () => {
    expect(await quota(app, ana)).toEqual({ limit: 2, remaining: 2, nextAvailableAt: null });

    expect((await chat(app, ana, 'Primera idea')).res.status).toBe(200);
    expect(await quota(app, ana)).toEqual({ limit: 2, remaining: 1, nextAvailableAt: '2026-03-11T15:00:00.000Z' });

    vi.setSystemTime(new Date('2026-03-10T18:30:00.000Z'));
    expect((await chat(app, ana, 'Segunda idea')).res.status).toBe(200);
    expect(await quota(app, ana)).toEqual({ limit: 2, remaining: 0, nextAvailableAt: '2026-03-11T15:00:00.000Z' });

    const third = await chat(app, ana, 'Tercera idea');
    expect(third.res.status).toBe(429);
    expect(third.res.headers.get('retry-after')).toBe(String(20.5 * 3600));
    expect(await third.res.json()).toEqual({
      error: 'Ya usaste tus 2 conversaciones de hoy. Podrás iniciar otra en 20 h 30 min.',
      nextAvailableAt: '2026-03-11T15:00:00.000Z',
    });
  });

  it('gives a conversation back 24 hours after it was started', async () => {
    await chat(app, ana, 'Primera idea');
    vi.setSystemTime(Date.now() + 3 * HOUR);
    await chat(app, ana, 'Segunda idea');

    vi.setSystemTime(new Date('2026-03-11T14:59:00.000Z'));
    expect((await chat(app, ana, 'Todavía no')).res.status).toBe(429);

    vi.setSystemTime(new Date('2026-03-11T15:00:01.000Z'));
    expect(await quota(app, ana)).toEqual({ limit: 2, remaining: 1, nextAvailableAt: '2026-03-11T18:00:00.000Z' });
    expect((await chat(app, ana, 'Tercera idea')).res.status).toBe(200);
    expect((await chat(app, ana, 'Cuarta idea')).res.status).toBe(429);
  });

  it('does not charge for continuing a conversation, which still has its own turn limit', async () => {
    const limited = createTestApp(repo, { MAX_TURNS_PER_CONVERSATION: '3' });
    const first = await chat(limited, ana, 'Primera idea');
    await chat(limited, ana, 'Segunda idea');
    expect((await quota(limited, ana)).remaining).toBe(0);

    expect((await chat(limited, ana, '¿Cuánto costaría?', first.conversationId)).res.status).toBe(200);
    expect((await chat(limited, ana, '¿Y en cuánto tiempo?', first.conversationId)).res.status).toBe(200);
    expect((await quota(limited, ana)).remaining).toBe(0);

    const overTurns = await chat(limited, ana, 'Un mensaje más', first.conversationId);
    expect(overTurns.res.status).toBe(429);
    expect((await overTurns.res.json()).error).toContain('límite de mensajes de esta conversación');
  });

  it('counts each account separately', async () => {
    await chat(app, ana, 'Primera idea');
    await chat(app, ana, 'Segunda idea');
    const beto = await signIn(app, 'token-beto');
    expect((await quota(app, beto)).remaining).toBe(2);
    expect((await chat(app, beto, 'La idea de Beto')).res.status).toBe(200);
    expect((await chat(app, ana, 'Tercera idea')).res.status).toBe(429);
  });

  it('refuses the extra conversation before spending anything on it', async () => {
    const llm = createMockProvider(0);
    const route = vi.spyOn(llm, 'route');
    // One more conversation would be allowed by the IP limit, so only the account limit can refuse it.
    const strict = createTestApp(repo, { CONVERSATIONS_PER_DAY_PER_USER: '1', CONVERSATIONS_PER_DAY_PER_IP: '2' }, { llm });
    await chat(strict, ana, 'Primera idea');
    route.mockClear();

    const refused = await chat(strict, ana, 'Segunda idea');
    expect(refused.res.status).toBe(429);
    expect((await refused.res.json()).error).toBe('Ya usaste tu conversación de hoy. Podrás iniciar otra en 24 h.');
    expect(route).not.toHaveBeenCalled();
    expect(repo.conversationStartsSince(1, new Date(0))).toHaveLength(1);

    // The refused attempt did not use up the IP's second conversation: another account still gets it.
    expect((await chat(strict, await signIn(strict, 'token-beto'), 'La idea de Beto')).res.status).toBe(200);
  });

  it('exempts the accounts listed in UNLIMITED_EMAILS', async () => {
    const open = createTestApp(repo, { UNLIMITED_EMAILS: 'otra@example.com, Ana@Example.com' });
    expect(await quota(open, ana)).toEqual({ limit: null, remaining: null, nextAvailableAt: null });
    for (const idea of ['Primera idea', 'Segunda idea', 'Tercera idea']) {
      expect((await chat(open, ana, idea)).res.status).toBe(200);
    }
    const beto = await signIn(open, 'token-beto');
    expect((await quota(open, beto)).limit).toBe(2);
  });
});

describe('conversations per account after a restart', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'validador-'));
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('keeps counting from the database, not from memory', async () => {
    const path = join(dir, 'validador.db');

    let repo = createRepository(path);
    let app = createTestApp(repo);
    const cookie = await signIn(app);
    await chat(app, cookie, 'Primera idea');
    const second = await chat(app, cookie, 'Segunda idea');
    repo.close();

    // A new process: fresh in-memory limiters, same database file and session secret.
    repo = createRepository(path);
    app = createTestApp(repo);
    const afterRestart = await chat(app, cookie, 'Tercera idea');
    expect(afterRestart.res.status).toBe(429);
    expect((await afterRestart.res.json()).nextAvailableAt).toEqual(expect.any(String));
    expect((await chat(app, cookie, 'Sigo con la segunda', second.conversationId)).res.status).toBe(200);
    repo.close();
  });
});
