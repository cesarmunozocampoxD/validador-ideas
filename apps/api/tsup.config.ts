import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  clean: true,
  noExternal: ['@validador/shared'],
  // node:sqlite only exists with its prefix; don't let the bundler strip it.
  removeNodeProtocol: false,
});
