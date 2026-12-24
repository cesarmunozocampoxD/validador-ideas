import { randomBytes } from 'node:crypto';
import { z } from 'zod';

const Effort = z.enum(['low', 'medium', 'high', 'xhigh', 'max']);

const EnvSchema = z
  .object({
    // API_PORT wins over PORT so a dev tool that sets PORT for the web server can't hijack the API port.
    PORT: z.coerce.number().int().default(8787),
    LLM_MODE: z.enum(['anthropic', 'mock']).default('anthropic'),
    ANTHROPIC_MODEL: z.string().default('claude-opus-5-5'),
    EFFORT_ROUTING: Effort.default('low'),
    EFFORT_AGENTS: Effort.default('medium'),
    EFFORT_BRIEF: Effort.default('medium'),
    MAX_TOKENS_AGENT: z.coerce.number().int().positive().default(8000),

    DATABASE_PATH: z.string().default('./data/validador.db'),
    WEB_DIST_PATH: z.string().default('../web/dist'),
    ALLOWED_ORIGINS: z.string().default('http://localhost:5180'),
    TRUST_PROXY: z.stringbool().default(false),
    // Use a header the proxy overwrites (Fly: fly-client-ip); clients can forge the first X-Forwarded-For entry.
    CLIENT_IP_HEADER: z.string().default('x-forwarded-for'),
    HASH_SALT: z.string().default('cambia-este-valor'),

    // OAuth client ID of "Sign in with Google"; it is public and reaches the browser through GET /api/me.
    GOOGLE_CLIENT_ID: z.string().optional(),
    // Signs the session cookie. Changing it signs everyone out.
    SESSION_SECRET: z.string().min(32, 'SESSION_SECRET debe tener al menos 32 caracteres.').optional(),

    MAX_TURNS_PER_CONVERSATION: z.coerce.number().int().positive().default(12),
    CONVERSATIONS_PER_DAY_PER_USER: z.coerce.number().int().positive().default(2),
    // Comma-separated emails of accounts exempt from the per-account limit (the owner's, for demos and tests).
    UNLIMITED_EMAILS: z.string().default(''),
    MESSAGES_PER_HOUR_PER_IP: z.coerce.number().int().positive().default(40),
    CONVERSATIONS_PER_DAY_PER_IP: z.coerce.number().int().positive().default(8),
    MESSAGES_PER_DAY_TOTAL: z.coerce.number().int().positive().default(200),

    EMAILJS_SERVICE_ID: z.string().optional(),
    EMAILJS_TEMPLATE_ID: z.string().optional(),
    EMAILJS_PUBLIC_KEY: z.string().optional(),
    EMAILJS_PRIVATE_KEY: z.string().optional(),
    ADMIN_TOKEN: z.string().min(24).optional(),

    CONSULTANT_NAME: z.string().default('César Muñoz Ocampo'),
    CONSULTANT_CONTACT_URL: z.string().default('https://cesarmunozocampoxD.github.io/cmo-porfolio/contacto'),
  })
  .superRefine((env, ctx) => {
    // Only the mock provider may run without real accounts: it costs nothing and signs in a test account.
    if (env.LLM_MODE !== 'anthropic') return;
    for (const key of ['GOOGLE_CLIENT_ID', 'SESSION_SECRET'] as const) {
      if (!env[key]) ctx.addIssue({ code: 'custom', path: [key], message: `${key} es obligatorio con LLM_MODE=anthropic.` });
    }
  });

export type Config = z.infer<typeof EnvSchema> & { allowedOrigins: string[]; sessionSecret: string; unlimitedEmails: string[] };

const list = (value: string) => value.split(',').map((item) => item.trim()).filter(Boolean);

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => {
  // Treat `KEY=` lines in .env as unset so optional values fall back to their defaults.
  const defined = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  const parsed = EnvSchema.parse({ ...defined, PORT: defined.API_PORT ?? defined.PORT });
  return {
    ...parsed,
    allowedOrigins: list(parsed.ALLOWED_ORIGINS),
    unlimitedEmails: list(parsed.UNLIMITED_EMAILS.toLowerCase()),
    // Without a secret (mock mode only) sessions last until the API restarts.
    sessionSecret: parsed.SESSION_SECRET ?? randomBytes(32).toString('hex'),
  };
};
