import { sql } from 'drizzle-orm';
import { config } from '../config.js';
import { db } from '../db/client.js';
import { storage } from '../storage/index.js';
import { redis, redisHealthy } from '../cache/redis.js';

/** Runs one dependency check with a timeout, so a hung dependency cannot hang the probe. */
async function timed(name, fn) {
  const started = Date.now();
  let timer;
  try {
    await Promise.race([
      fn(),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`timed out after ${config.healthCheckTimeoutMs} ms`)),
          config.healthCheckTimeoutMs
        );
      })
    ]);
    return { name, status: 'ok', latencyMs: Date.now() - started };
  } catch (err) {
    return { name, status: 'error', latencyMs: Date.now() - started, error: String(err?.message || err).slice(0, 200) };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Readiness: the database and file storage must work (they decide 200 vs 503, which is what
 * the uptime monitor and the load balancer act on). Redis is reported but never fails the
 * check: rate limiting fails open without it. Job queue state is informational.
 */
export async function runHealthChecks() {
  const results = await Promise.all([
    timed('database', () => db.execute(sql`select 1`)),
    timed('storage', () => storage.healthy()),
    ...(redis ? [timed('redis', () => redisHealthy())] : [])
  ]);

  const checks = {};
  const details = {};
  for (const r of results) {
    checks[r.name] = r.status;
    details[r.name] = { latencyMs: r.latencyMs, ...(r.error ? { error: r.error } : {}) };
  }

  let jobs;
  if (checks.database === 'ok') {
    try {
      const { rows } = await db.execute(sql`
        SELECT count(*) FILTER (WHERE status = 'failed')::int AS failed,
               count(*) FILTER (WHERE status = 'pending' AND run_at <= now() - interval '10 minutes')::int AS stuck
        FROM jobs`);
      jobs = rows[0];
    } catch {
      jobs = undefined;
    }
  }

  const ok = checks.database === 'ok' && checks.storage === 'ok';
  return {
    ok,
    body: {
      status: ok ? 'ok' : 'degraded',
      service: 'SuperShelf Cloud PDF Engine',
      version: '1.2.0',
      release: config.release,
      checks,
      details,
      ...(jobs ? { jobs } : {}),
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString()
    }
  };
}
