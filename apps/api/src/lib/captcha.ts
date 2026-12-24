import type { Config } from '../config';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export type CaptchaVerifier = (token: string, ip: string) => Promise<boolean>;

/** Returns null when Turnstile isn't configured, which leaves new conversations unguarded. */
export const createCaptchaVerifier = (config: Config, fetchImpl: typeof fetch = fetch): CaptchaVerifier | null => {
  const secret = config.TURNSTILE_SECRET_KEY;
  if (!secret || !config.TURNSTILE_SITE_KEY) return null;

  return async (token, ip) => {
    try {
      const body = new URLSearchParams({ secret, response: token });
      if (ip !== 'unknown') body.set('remoteip', ip);
      const res = await fetchImpl(VERIFY_URL, { method: 'POST', body, signal: AbortSignal.timeout(5000) });
      const result = (await res.json()) as { success?: boolean; 'error-codes'?: string[] };
      if (!result.success) console.warn('[captcha] Verificación rechazada', result['error-codes']);
      return result.success === true;
    } catch (error) {
      // Fails closed: an unverifiable visitor can't start a conversation that spends model budget.
      console.error('[captcha] No se pudo verificar el token', error);
      return false;
    }
  };
};
