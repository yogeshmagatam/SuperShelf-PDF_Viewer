/**
 * Starts the real SuperShelf server for Playwright: in-memory Postgres (PGlite), a
 * throwaway data directory, the built client from client/dist, and a known admin.
 * Run `npm run build:client` first so the dashboard and /embed pages are served.
 */
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { E2E_PORT, E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD } from './fixtures.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
if (!fs.existsSync(path.join(root, 'client', 'dist', 'index.html'))) {
  console.error('client/dist is missing. Run "npm run build:client" before the end-to-end tests.');
  process.exit(1);
}

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'supershelf-e2e-'));
const cleanup = () => fs.rmSync(dataDir, { recursive: true, force: true });
process.on('exit', cleanup);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));

Object.assign(process.env, {
  // Not "test": in test mode the server does not listen or run its job worker.
  NODE_ENV: 'development',
  PORT: String(E2E_PORT),
  SUPERSHELF_DATA_DIR: dataDir,
  SUPERSHELF_SECRET_KEY: crypto.randomBytes(48).toString('base64url'),
  ADMIN_EMAIL: E2E_ADMIN_EMAIL,
  ADMIN_PASSWORD: E2E_ADMIN_PASSWORD,
  GOOGLE_CLIENT_ID: '',
  ALLOWED_SIGNUP_DOMAINS: '',
  SEED_DEMO_DATA: 'true',
  DATABASE_URL: '',
  PGLITE_DIR: 'memory://',
  STORAGE_DRIVER: 'local',
  DISABLE_RATE_LIMITS: 'true',
  ANTHROPIC_API_KEY: '',
  ANTHROPIC_AUTH_TOKEN: '',
  CORS_ORIGINS: `http://localhost:${E2E_PORT}`,
  LOG_LEVEL: 'warn'
});

await import('../../server/index.js');
