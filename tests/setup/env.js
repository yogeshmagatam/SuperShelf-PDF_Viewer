/**
 * Runs in every Vitest worker before a test file is imported. It gives each file a
 * throwaway data directory, an in-memory database and fresh secrets, so tests are
 * deterministic and never touch server/data or a real Postgres / S3 / Claude account.
 *
 * Variables are assigned (even to '') before server/config.js loads server/.env,
 * and process.loadEnvFile never overrides variables that are already set.
 */
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll } from 'vitest';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'supershelf-test-'));

Object.assign(process.env, {
  NODE_ENV: 'test',
  SUPERSHELF_DATA_DIR: dataDir,
  SUPERSHELF_SECRET_KEY: crypto.randomBytes(48).toString('base64url'),
  ADMIN_EMAIL: 'admin@supershelf.test',
  ADMIN_PASSWORD: crypto.randomBytes(18).toString('base64url'),
  GOOGLE_CLIENT_ID: '',
  ALLOWED_SIGNUP_DOMAINS: '',
  SEED_DEMO_DATA: 'true',
  DATABASE_URL: '',
  REDIS_URL: '',
  SELF_SIGNUP_ENABLED: 'false',
  BILLING_PROVIDER: '',
  SENTRY_DSN: '',
  CLIENT_SENTRY_DSN: 'https://public@o0.ingest.sentry.io/1',
  METRICS_TOKEN: 'test-metrics-token-0123456789abcdef',
  PGLITE_DIR: 'memory://',
  STORAGE_DRIVER: 'local',
  DISABLE_RATE_LIMITS: 'true',
  LOG_LEVEL: 'silent'
});

afterAll(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});
