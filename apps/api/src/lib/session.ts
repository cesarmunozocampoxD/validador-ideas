import type { Context } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';

const COOKIE = 'validador_session';
// Google ID tokens last one hour, so the API keeps its own session instead of reusing them.
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

// localhost is the only host served over plain HTTP (npm run dev, docker run), and some browsers drop
// Secure cookies there. Every other host is behind HTTPS.
const isLocalhost = (c: Context) => ['localhost', '127.0.0.1', '[::1]'].includes(new URL(c.req.url).hostname);

export const createSessions = (secret: string) => {
  const attributes = (c: Context) => ({ httpOnly: true, secure: !isLocalhost(c), sameSite: 'Lax', path: '/' }) as const;

  return {
    async start(c: Context, userId: number) {
      const expiresAt = Date.now() + SESSION_TTL_MS;
      await setSignedCookie(c, COOKIE, `${userId}.${expiresAt}`, secret, { ...attributes(c), maxAge: SESSION_TTL_MS / 1000 });
    },

    /** The signed-in user's id; null when the cookie is missing, was tampered with or has expired. */
    async userId(c: Context): Promise<number | null> {
      const value = await getSignedCookie(c, secret, COOKIE);
      if (!value) return null;
      const [userId, expiresAt] = value.split('.').map(Number);
      return userId !== undefined && Number.isInteger(userId) && expiresAt !== undefined && expiresAt > Date.now() ? userId : null;
    },

    end(c: Context) {
      deleteCookie(c, COOKIE, attributes(c));
    },
  };
};

export type Sessions = ReturnType<typeof createSessions>;
