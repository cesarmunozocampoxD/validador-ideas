import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { createCaptchaVerifier } from '../src/lib/captcha';

const config = (env: Record<string, string> = {}) => loadConfig({ LLM_MODE: 'mock', ...env });
const keys = { TURNSTILE_SITE_KEY: 'site', TURNSTILE_SECRET_KEY: 'secret' };

describe('createCaptchaVerifier', () => {
  it('stays off unless both keys are configured', () => {
    expect(createCaptchaVerifier(config())).toBeNull();
    expect(createCaptchaVerifier(config({ TURNSTILE_SITE_KEY: 'site' }))).toBeNull();
    expect(createCaptchaVerifier(config(keys))).not.toBeNull();
  });

  it('sends the secret, token and IP, and returns the verdict', async () => {
    const calls: URLSearchParams[] = [];
    const fakeFetch = (async (_url: unknown, init?: RequestInit) => {
      const body = init?.body as URLSearchParams;
      calls.push(body);
      return Response.json({ success: body.get('response') === 'bueno' });
    }) as typeof fetch;
    const verify = createCaptchaVerifier(config(keys), fakeFetch)!;

    expect(await verify('bueno', '203.0.113.1')).toBe(true);
    expect(await verify('malo', 'unknown')).toBe(false);
    expect(Object.fromEntries(calls[0]!)).toEqual({ secret: 'secret', response: 'bueno', remoteip: '203.0.113.1' });
    expect(calls[1]!.has('remoteip')).toBe(false);
  });

  it('fails closed when the verification service is unreachable', async () => {
    const verify = createCaptchaVerifier(config(keys), (async () => {
      throw new Error('sin red');
    }) as typeof fetch)!;
    expect(await verify('bueno', '203.0.113.1')).toBe(false);
  });
});
