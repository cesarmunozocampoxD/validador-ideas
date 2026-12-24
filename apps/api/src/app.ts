import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { Hono, type Context } from 'hono';
import { bearerAuth } from 'hono/bearer-auth';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { csrf } from 'hono/csrf';
import { createMiddleware } from 'hono/factory';
import { secureHeaders } from 'hono/secure-headers';
import { streamSSE } from 'hono/streaming';
import { getConnInfo } from '@hono/node-server/conninfo';
import { serveStatic } from '@hono/node-server/serve-static';
import { z } from 'zod';
import {
  LeadSchema,
  LIMITS,
  type ChatEvent,
  type ConversationQuota,
  type ConversationState,
  type SessionState,
} from '@validador/shared';
import type { Config } from './config';
import type { Repository, User } from './lib/db';
import type { GoogleTokenVerifier } from './lib/google';
import type { Notifier } from './lib/notify';
import { RateLimiter } from './lib/rateLimit';
import { createSessions } from './lib/session';
import { LlmRefusalError, type LlmProvider } from './llm/types';
import { runTurn } from './orchestrator';
import { countUserTurns } from './agents/transcript';

interface AppDeps {
  config: Config;
  repo: Repository;
  llm: LlmProvider;
  notify: Notifier;
  /** Null turns Google sign-in off; with LLM_MODE=mock the API then signs in a test account instead. */
  verifyGoogleToken: GoogleTokenVerifier | null;
}

type Env = { Variables: { user: User } };

const ChatRequestSchema = z.object({
  conversationId: z.uuid().optional(),
  message: z.string().trim().min(1).max(LIMITS.maxMessageChars),
});

const CredentialSchema = z.object({ credential: z.string().min(1) });

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const DEMO_ACCOUNT = { sub: 'demo', email: 'demo@example.com', name: 'Cuenta de prueba' };

const describeWait = (ms: number): string => {
  const minutes = Math.ceil(ms / MINUTE);
  if (minutes <= 1) return 'en un minuto';
  if (minutes < 60) return `en ${minutes} min`;
  return minutes % 60 ? `en ${Math.floor(minutes / 60)} h ${minutes % 60} min` : `en ${minutes / 60} h`;
};

const describeError = (error: unknown): string => {
  if (error instanceof LlmRefusalError) return error.message;
  if (error instanceof Anthropic.RateLimitError || (error instanceof Anthropic.APIError && error.status === 529)) {
    return 'El panel está muy ocupado en este momento. Intenta de nuevo en un minuto.';
  }
  return 'Ocurrió un problema al generar la respuesta. Intenta de nuevo.';
};

export const createApp = ({ config, repo, llm, notify, verifyGoogleToken }: AppDeps) => {
  const app = new Hono<Env>();
  const sessions = createSessions(config.sessionSecret);
  const demoLogin = !verifyGoogleToken && config.LLM_MODE === 'mock';
  const messageLimiter = new RateLimiter(config.MESSAGES_PER_HOUR_PER_IP, HOUR);
  const conversationLimiter = new RateLimiter(config.CONVERSATIONS_PER_DAY_PER_IP, DAY);
  const busy = new Set<string>();

  const clientIp = (c: Context): string => {
    if (config.TRUST_PROXY) {
      const forwarded = c.req.header(config.CLIENT_IP_HEADER)?.split(',')[0]?.trim();
      if (forwarded) return forwarded;
    }
    try {
      return getConnInfo(c).remote.address ?? 'unknown';
    } catch {
      return 'unknown';
    }
  };
  const hashClient = (ip: string) => createHash('sha256').update(`${config.HASH_SALT}:${ip}`).digest('hex').slice(0, 32);

  const currentUser = async (c: Context): Promise<User | null> => {
    const userId = await sessions.userId(c);
    return userId === null ? null : repo.getUser(userId);
  };

  // Counted from SQLite on every request, so the allowance survives restarts and deploys.
  const quotaFor = (user: User): ConversationQuota => {
    if (config.unlimitedEmails.includes(user.email.toLowerCase())) return { limit: null, remaining: null, nextAvailableAt: null };
    const limit = config.CONVERSATIONS_PER_DAY_PER_USER;
    const starts = repo.conversationStartsSince(user.id, new Date(Date.now() - DAY));
    // The next one to be given back is the oldest that still counts against the limit.
    const next = starts[Math.max(0, starts.length - limit)];
    return {
      limit,
      remaining: Math.max(0, limit - starts.length),
      nextAvailableAt: next ? new Date(next.getTime() + DAY).toISOString() : null,
    };
  };

  const sessionState = (user: User | null): SessionState => ({
    user: user && { name: user.name, email: user.email },
    quota: user && quotaFor(user),
    googleClientId: verifyGoogleToken ? (config.GOOGLE_CLIENT_ID ?? null) : null,
    demoLogin,
  });

  const signIn = async (c: Context, profile: { sub: string; email: string; name: string }) => {
    const user = repo.upsertUser(profile);
    await sessions.start(c, user.id);
    return c.json(sessionState(user));
  };

  const requireUser = createMiddleware<Env>(async (c, next) => {
    const user = await currentUser(c);
    if (!user) return c.json({ error: 'Inicia sesión con Google para continuar.' }, 401);
    c.set('user', user);
    await next();
  });

  /** The conversation only if it belongs to the signed-in account; someone else's looks like it doesn't exist. */
  const ownConversation = (c: Context<Env>, id: string) => {
    const conversation = repo.getConversation(id);
    return conversation && conversation.userId === c.get('user').id ? conversation : null;
  };

  const conversationState = (id: string): ConversationState | null => {
    const conversation = repo.getConversation(id);
    if (!conversation) return null;
    const messages = repo.getMessages(id);
    return {
      id,
      messages,
      readyForBrief: conversation.readyForBrief,
      turnsLeft: Math.max(0, config.MAX_TURNS_PER_CONVERSATION - countUserTurns(messages)),
      hasLead: repo.hasLead(id),
    };
  };

  // Google's sign-in popup has to talk back to the page that opened it and must see which origin asked for it;
  // the defaults (COOP same-origin, Referrer-Policy no-referrer) break both.
  app.use('*', secureHeaders({ crossOriginOpenerPolicy: 'same-origin-allow-popups', referrerPolicy: 'strict-origin-when-cross-origin' }));
  app.use('/api/*', cors({ origin: config.allowedOrigins, allowMethods: ['GET', 'POST'] }));
  app.use('/api/*', bodyLimit({ maxSize: 16 * 1024 }));
  // Answers depend on the session cookie, so nothing in between may cache them.
  app.use('/api/*', async (c, next) => {
    await next();
    if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store');
  });
  // A form on another site must not be able to sign a visitor in to someone else's account.
  app.use('/api/auth/*', csrf());

  app.get('/api/health', (c) => c.json({ ok: true, mode: config.LLM_MODE }));

  app.get('/api/me', async (c) => c.json(sessionState(await currentUser(c))));

  if (verifyGoogleToken) {
    app.post('/api/auth/google', async (c) => {
      const parsed = CredentialSchema.safeParse(await c.req.json().catch(() => null));
      if (!parsed.success) return c.json({ error: 'Falta la credencial de Google.' }, 400);

      let profile;
      try {
        profile = await verifyGoogleToken(parsed.data.credential);
      } catch (error) {
        console.error('[auth] No se pudo verificar el token con Google', error);
        return c.json({ error: 'No pudimos comunicarnos con Google. Intenta de nuevo en un momento.' }, 503);
      }
      if (!profile) return c.json({ error: 'No pudimos verificar tu cuenta de Google. Intenta iniciar sesión de nuevo.' }, 401);
      return signIn(c, profile);
    });
  } else if (demoLogin) {
    app.post('/api/auth/demo', (c) => signIn(c, DEMO_ACCOUNT));
  }

  app.post('/api/auth/logout', (c) => {
    sessions.end(c);
    return c.json({ ok: true });
  });

  app.use('/api/chat', requireUser);
  app.use('/api/conversations/*', requireUser);

  app.post('/api/chat', async (c) => {
    const parsed = ChatRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: `El mensaje debe tener entre 1 y ${LIMITS.maxMessageChars} caracteres.` }, 400);

    const ip = clientIp(c);
    if (!messageLimiter.take(ip)) {
      return c.json({ error: 'Has enviado muchos mensajes en poco tiempo. Espera un poco e intenta de nuevo.' }, 429);
    }

    if (repo.countUserMessagesSince(new Date(Date.now() - DAY)) >= config.MESSAGES_PER_DAY_TOTAL) {
      return c.json({ error: 'El panel alcanzó su límite de mensajes por hoy. Intenta de nuevo mañana.' }, 429);
    }

    let conversationId = parsed.data.conversationId;
    if (conversationId) {
      if (!ownConversation(c, conversationId)) return c.json({ error: 'La conversación no existe.' }, 404);
      if (countUserTurns(repo.getMessages(conversationId)) >= config.MAX_TURNS_PER_CONVERSATION) {
        return c.json({ error: `Llegaste al límite de mensajes de esta conversación. Genera el resumen para continuar con ${config.CONSULTANT_NAME}.` }, 429);
      }
    } else {
      // Checked before the per-IP limiter so a refused attempt doesn't use up the IP's allowance too.
      const quota = quotaFor(c.get('user'));
      if (quota.remaining === 0 && quota.nextAvailableAt) {
        const wait = Date.parse(quota.nextAvailableAt) - Date.now();
        const used = quota.limit === 1 ? 'tu conversación' : `tus ${quota.limit} conversaciones`;
        c.header('Retry-After', String(Math.max(1, Math.ceil(wait / 1000))));
        return c.json({ error: `Ya usaste ${used} de hoy. Podrás iniciar otra ${describeWait(wait)}.`, nextAvailableAt: quota.nextAvailableAt }, 429);
      }
      if (!conversationLimiter.take(ip)) return c.json({ error: 'Alcanzaste el límite de conversaciones por hoy.' }, 429);
      conversationId = repo.createConversation(hashClient(ip), c.get('user').id).id;
    }

    if (busy.has(conversationId)) return c.json({ error: 'El panel todavía está respondiendo tu mensaje anterior.' }, 409);
    busy.add(conversationId);
    const id = conversationId;

    return streamSSE(c, async (stream) => {
      const controller = new AbortController();
      stream.onAbort(() => controller.abort());
      const emit = async (event: ChatEvent) => {
        if (!stream.aborted) await stream.writeSSE({ data: JSON.stringify(event) });
      };
      try {
        await emit({ type: 'conversation', conversationId: id });
        await runTurn({
          conversationId: id,
          message: parsed.data.message,
          maxTurns: config.MAX_TURNS_PER_CONVERSATION,
          repo,
          llm,
          emit,
          signal: controller.signal,
        });
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error('[chat] Error en el turno', error);
          await emit({ type: 'error', message: describeError(error) });
        }
      } finally {
        busy.delete(id);
        await emit({ type: 'done' });
      }
    });
  });

  app.get('/api/conversations/:id', (c) => {
    const id = c.req.param('id');
    const state = ownConversation(c, id) && conversationState(id);
    return state ? c.json(state) : c.json({ error: 'La conversación no existe.' }, 404);
  });

  app.post('/api/conversations/:id/brief', async (c) => {
    const id = c.req.param('id');
    if (!ownConversation(c, id)) return c.json({ error: 'La conversación no existe.' }, 404);
    const messages = repo.getMessages(id);
    if (countUserTurns(messages) === 0) return c.json({ error: 'Cuéntale tu idea al panel antes de generar el resumen.' }, 400);

    const cached = repo.getBrief(id);
    if (cached && cached.messageCount === messages.length) return c.json({ brief: cached.brief });

    if (!messageLimiter.take(clientIp(c))) return c.json({ error: 'Espera un poco antes de volver a generar el resumen.' }, 429);
    try {
      const brief = await llm.generateBrief(messages);
      repo.saveBrief(id, brief, messages.length);
      return c.json({ brief });
    } catch (error) {
      console.error('[brief] Error al generar el resumen', error);
      return c.json({ error: describeError(error) }, 502);
    }
  });

  app.post('/api/conversations/:id/lead', async (c) => {
    const id = c.req.param('id');
    if (!ownConversation(c, id)) return c.json({ error: 'La conversación no existe.' }, 404);
    const stored = repo.getBrief(id);
    if (!stored) return c.json({ error: 'Genera el resumen antes de enviar tus datos.' }, 409);
    if (repo.hasLead(id)) return c.json({ error: 'Ya enviaste tus datos para esta conversación.' }, 409);

    const parsed = LeadSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Revisa tu nombre, correo y la casilla de consentimiento.' }, 400);

    const leadId = repo.saveLead(id, parsed.data);
    const notified = await notify({ lead: parsed.data, brief: stored.brief, conversationId: id });
    if (notified) repo.markLeadNotified(leadId);
    return c.json({ ok: true });
  });

  if (config.ADMIN_TOKEN) {
    app.use('/api/admin/*', bearerAuth({ token: config.ADMIN_TOKEN }));
    app.get('/api/admin/leads', (c) => c.json({ leads: repo.listLeads() }));
    app.get('/api/admin/conversations/:id', (c) => {
      const state = conversationState(c.req.param('id'));
      return state ? c.json(state) : c.json({ error: 'La conversación no existe.' }, 404);
    });
  }

  app.all('/api/*', (c) => c.json({ error: 'No encontrado.' }, 404));

  if (existsSync(config.WEB_DIST_PATH)) {
    app.use('/*', serveStatic({ root: config.WEB_DIST_PATH }));
    app.get('*', serveStatic({ root: config.WEB_DIST_PATH, path: 'index.html' }));
  }

  return app;
};
