import { serve } from '@hono/node-server';
import { z } from 'zod';
import { createApp } from './app';
import { loadConfig, type Config } from './config';
import { createRepository } from './lib/db';
import { createGoogleVerifier } from './lib/google';
import { createNotifier } from './lib/notify';
import { createAnthropicProvider } from './llm/anthropic';
import { createMockProvider } from './llm/mock';

let config: Config;
try {
  config = loadConfig();
} catch (error) {
  console.error(`Configuración inválida:\n${error instanceof z.ZodError ? z.prettifyError(error) : error}`);
  process.exit(1);
}

const repo = createRepository(config.DATABASE_PATH);
const llm = config.LLM_MODE === 'mock' ? createMockProvider() : createAnthropicProvider(config);
const verifyGoogleToken = config.GOOGLE_CLIENT_ID ? createGoogleVerifier(config.GOOGLE_CLIENT_ID) : null;
const app = createApp({ config, repo, llm, notify: createNotifier(config), verifyGoogleToken });

const server = serve({ fetch: app.fetch, port: config.PORT }, (info) => {
  console.info(`API lista en http://localhost:${info.port} (LLM: ${config.LLM_MODE}, modelo: ${config.ANTHROPIC_MODEL})`);
  if (!verifyGoogleToken) console.info('Sin GOOGLE_CLIENT_ID: el inicio de sesión usa una cuenta de prueba.');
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
