import { serve } from '@hono/node-server';
import { createApp } from './app';
import { loadConfig } from './config';
import { createCaptchaVerifier } from './lib/captcha';
import { createRepository } from './lib/db';
import { createNotifier } from './lib/notify';
import { createAnthropicProvider } from './llm/anthropic';
import { createMockProvider } from './llm/mock';

const config = loadConfig();
const repo = createRepository(config.DATABASE_PATH);
const llm = config.LLM_MODE === 'mock' ? createMockProvider() : createAnthropicProvider(config);
const verifyCaptcha = createCaptchaVerifier(config);
const app = createApp({ config, repo, llm, notify: createNotifier(config), verifyCaptcha });

const server = serve({ fetch: app.fetch, port: config.PORT }, (info) => {
  console.info(`API lista en http://localhost:${info.port} (LLM: ${config.LLM_MODE}, modelo: ${config.ANTHROPIC_MODEL}, captcha: ${verifyCaptcha ? 'sí' : 'no'})`);
});

server.on('error', (error) => {
  console.error(`No se pudo iniciar la API en el puerto ${config.PORT}:`, error.message);
  process.exit(1);
});

const shutdown = () => {
  server.close();
  repo.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
