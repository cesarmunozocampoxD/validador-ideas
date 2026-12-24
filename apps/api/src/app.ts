import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { Hono, type Context } from 'hono';
import { bearerAuth } from 'hono/bearer-auth';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { streamSSE } from 'hono/streaming';
import { getConnInfo } from '@hono/node-server/conninfo';
import { serveStatic } from '@hono/node-server/serve-static';
import { z } from 'zod';
import { LeadSchema, LIMITS, type ChatEvent, type ConversationState } from '@validador/shared';
import type { Config } from './config';
import type { CaptchaVerifier } from './lib/captcha';
import type { Repository } from './lib/db';
import type { Notifier } from './lib/notify';
import { LlmRefusalError, type LlmProvider } from './llm/types';
import { runTurn } from './orchestrator';
import { countUserTurns } from './agents/transcript';

interface AppDeps {
  config: Config;
  repo: Repository;
  llm: LlmProvider;
  notify: Notifier;
  verifyCaptcha?: CaptchaVerifier | null;
}

const ChatRequestSchema = z.object({
  conversationId: z.uuid().optional(),
  message: z.string().trim().min(1).max(LIMITS.maxMessageChars),
  captchaToken: z.string().min(1).max(2048).optional(),
});

const HOUR = 60 * 60 * 1000;

const describeError = (error: unknown): string => {
  if (error instanceof LlmRefusalError) return error.message;
  if (error instanceof Anthropic.RateLimitError || (error instanceof Anthropic.APIError && error.status === 529)) {
    return 'El panel está muy ocupado en este momento. Intenta de nuevo en un minuto.';
  }
  return 'Ocurrió un problema al generar la respuesta. Intenta de nuevo.';
};

export const createApp = ({ config, repo, llm, notify, verifyCaptcha = null }: AppDeps) => {
  const app = new Hono();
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

  const takeMessage = (ip: string) => repo.takeRateLimit('messages', hashClient(ip), config.MESSAGES_PER_HOUR_PER_IP, HOUR);
  const takeConversation = (ip: string) =>
    repo.takeRateLimit('conversations', hashClient(ip), config.CONVERSATIONS_PER_DAY_PER_IP, 24 * HOUR);
  const dailyCapReached = () => repo.countUsageSince(new Date(Date.now() - 24 * HOUR)) >= config.MESSAGES_PER_DAY_TOTAL;
  const DAILY_CAP_ERROR = 'El panel alcanzó su límite de uso por hoy. Intenta de nuevo mañana.';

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

  app.use('*', secureHeaders());
  app.use('/api/*', cors({ origin: config.allowedOrigins, allowMethods: ['GET', 'POST'] }));
  app.use('/api/*', bodyLimit({ maxSize: 16 * 1024 }));

  app.get('/api/health', (c) => c.json({ ok: true, mode: config.LLM_MODE }));

  app.get('/api/config', (c) => c.json({ turnstileSiteKey: verifyCaptcha ? (config.TURNSTILE_SITE_KEY ?? null) : null }));

  app.post('/api/chat', async (c) => {
    const parsed = ChatRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: `El mensaje debe tener entre 1 y ${LIMITS.maxMessageChars} caracteres.` }, 400);

    const ip = clientIp(c);
    if (!takeMessage(ip)) {
      return c.json({ error: 'Has enviado muchos mensajes en poco tiempo. Espera un poco e intenta de nuevo.' }, 429);
    }

    if (dailyCapReached()) return c.json({ error: DAILY_CAP_ERROR }, 429);

    let conversationId = parsed.data.conversationId;
    if (conversationId) {
      if (!repo.getConversation(conversationId)) return c.json({ error: 'La conversación no existe.' }, 404);
      if (countUserTurns(repo.getMessages(conversationId)) >= config.MAX_TURNS_PER_CONVERSATION) {
        return c.json({ error: `Llegaste al límite de mensajes de esta conversación. Genera el resumen para continuar con ${config.CONSULTANT_NAME}.` }, 429);
      }
    } else {
      if (verifyCaptcha && !(parsed.data.captchaToken && (await verifyCaptcha(parsed.data.captchaToken, ip)))) {
        return c.json({ error: 'No pudimos verificar que eres una persona. Intenta de nuevo.' }, 403);
      }
      if (!takeConversation(ip)) return c.json({ error: 'Alcanzaste el límite de conversaciones por hoy.' }, 429);
      conversationId = repo.createConversation(hashClient(ip)).id;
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
    const state = conversationState(c.req.param('id'));
    return state ? c.json(state) : c.json({ error: 'La conversación no existe.' }, 404);
  });

  app.post('/api/conversations/:id/brief', async (c) => {
    const id = c.req.param('id');
    if (!repo.getConversation(id)) return c.json({ error: 'La conversación no existe.' }, 404);
    const messages = repo.getMessages(id);
    if (countUserTurns(messages) === 0) return c.json({ error: 'Cuéntale tu idea al panel antes de generar el resumen.' }, 400);

    const cached = repo.getBrief(id);
    if (cached && cached.messageCount === messages.length) return c.json({ brief: cached.brief });

    if (!takeMessage(clientIp(c))) return c.json({ error: 'Espera un poco antes de volver a generar el resumen.' }, 429);
    if (dailyCapReached()) return c.json({ error: DAILY_CAP_ERROR }, 429);
    repo.recordBriefRun();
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
    if (!repo.getConversation(id)) return c.json({ error: 'La conversación no existe.' }, 404);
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
