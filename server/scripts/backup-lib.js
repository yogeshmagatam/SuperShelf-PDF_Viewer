// Shared helpers for backup.js and restore-test.js.
import { spawn } from 'child_process';

/** Backups go to their own bucket with their own credentials, never the documents bucket. */
export function backupConfig() {
  const env = process.env;
  const cfg = {
    bucket: env.BACKUP_S3_BUCKET || '',
    prefix: env.BACKUP_PREFIX || `postgres/${env.BACKUP_ENV || 'unknown'}/`,
    region: env.BACKUP_S3_REGION || 'auto',
    endpoint: env.BACKUP_S3_ENDPOINT || undefined,
    accessKeyId: env.BACKUP_S3_ACCESS_KEY_ID || '',
    secretAccessKey: env.BACKUP_S3_SECRET_ACCESS_KEY || '',
    forcePathStyle: ['1', 'true', 'yes'].includes(String(env.BACKUP_S3_FORCE_PATH_STYLE).toLowerCase())
  };
  const required = {
    bucket: 'BACKUP_S3_BUCKET',
    accessKeyId: 'BACKUP_S3_ACCESS_KEY_ID',
    secretAccessKey: 'BACKUP_S3_SECRET_ACCESS_KEY'
  };
  const missing = Object.keys(required).filter(k => !cfg[k]);
  if (missing.length) {
    throw new Error(`Backup storage is not configured (missing ${missing.map(k => required[k]).join(', ')}).`);
  }
  return cfg;
}

export async function s3Client(cfg) {
  const sdk = await import('@aws-sdk/client-s3');
  const client = new sdk.S3Client({
    region: cfg.region,
    endpoint: cfg.endpoint,
    forcePathStyle: cfg.forcePathStyle,
    credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey }
  });
  return { sdk, client };
}

/** Runs a command, inheriting stderr; rejects on a non-zero exit. */
export function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'], ...opts });
    child.on('error', reject);
    child.on('exit', code => (code === 0 ? resolve() : reject(new Error(`${cmd} exited with code ${code}`))));
  });
}

export function requireEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`${name} must be set.`);
  return v;
}

/** Optional alert: POSTs a JSON message to BACKUP_ALERT_WEBHOOK_URL (Slack-compatible). */
export async function alert(text) {
  const url = process.env.BACKUP_ALERT_WEBHOOK_URL;
  if (!url) return;
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
  } catch (err) {
    console.error('Could not send alert:', err.message);
  }
}
