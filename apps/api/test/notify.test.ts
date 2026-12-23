import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config';
import { createNotifier } from '../src/lib/notify';
import { createMockProvider } from '../src/llm/mock';

const emailConfig = {
  LLM_MODE: 'mock',
  EMAILJS_SERVICE_ID: 'service_test',
  EMAILJS_TEMPLATE_ID: 'template_test',
  EMAILJS_PUBLIC_KEY: 'public_test',
  EMAILJS_PRIVATE_KEY: 'private_test',
};

const notification = async () => ({
  lead: { name: 'Ana López', email: 'ana@example.com', company: '', phone: '', consent: true as const },
  brief: await createMockProvider(0).generateBrief([]),
  conversationId: 'conv-1',
});

describe('createNotifier', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends the lead and brief through EmailJS', async () => {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response('OK'));
    vi.stubGlobal('fetch', fetchMock);

    expect(await createNotifier(loadConfig(emailConfig))(await notification())).toBe(true);

    const [url, init] = fetchMock.mock.calls[0]!;
    const body = JSON.parse(String(init.body));
    expect(url).toBe('https://api.emailjs.com/api/v1.0/email/send');
    expect(body).toMatchObject({ service_id: 'service_test', user_id: 'public_test', accessToken: 'private_test' });
    expect(body.template_params).toMatchObject({ name: 'Ana López', email: 'ana@example.com' });
    expect(body.template_params.message).toContain('ana@example.com');
  });

  it('reports failure when EmailJS rejects the message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', async () => new Response('rechazado', { status: 403 }));
    expect(await createNotifier(loadConfig(emailConfig))(await notification())).toBe(false);
  });

  it('does not call EmailJS when it is not configured', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await createNotifier(loadConfig({ LLM_MODE: 'mock' }))(await notification())).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
