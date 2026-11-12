import { sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { jobs } from '../db/schema.js';
import * as Sentry from '@sentry/node';
import { logger } from '../http/logger.js';
import { jobsFailed } from '../observability/metrics.js';

/** Runs stuck in 'running' longer than this are assumed crashed and retried. */
const STALE_LOCK_MINUTES = 10;

const handlers = new Map();

export function registerJob(type, handler) {
  handlers.set(type, handler);
}

export async function enqueue(type, payload = {}, { delaySeconds = 0, maxAttempts = 5 } = {}) {
  const [job] = await db
    .insert(jobs)
    .values({
      type,
      payload,
      maxAttempts,
      runAt: new Date(Date.now() + delaySeconds * 1000)
    })
    .returning({ id: jobs.id });
  return job.id;
}

/** Atomically claims the next due job. Safe with many workers (FOR UPDATE SKIP LOCKED). */
async function claimNext() {
  const result = await db.execute(sql`
    UPDATE jobs SET status = 'running', locked_at = now(), attempts = attempts + 1
    WHERE id = (
      SELECT id FROM jobs
      WHERE (status = 'pending' AND run_at <= now())
         OR (status = 'running' AND locked_at < now() - make_interval(mins => ${STALE_LOCK_MINUTES}))
      ORDER BY run_at, id
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, type, payload, attempts, max_attempts AS "maxAttempts"`);
  return result.rows[0] || null;
}

async function finish(id) {
  await db.execute(sql`UPDATE jobs SET status = 'done', locked_at = NULL, last_error = NULL WHERE id = ${id}`);
}

async function fail(job, err) {
  const message = String(err?.stack || err).slice(0, 2000);
  if (job.attempts >= job.maxAttempts) {
    await db.execute(
      sql`UPDATE jobs SET status = 'failed', locked_at = NULL, last_error = ${message} WHERE id = ${job.id}`
    );
    jobsFailed.inc({ type: job.type });
    Sentry.captureException(err, { tags: { jobType: job.type }, extra: { jobId: job.id, attempts: job.attempts } });
    return 'failed';
  }
  const backoff = Math.min(2 ** job.attempts * 5, 3600);
  await db.execute(sql`
    UPDATE jobs SET status = 'pending', locked_at = NULL, last_error = ${message},
      run_at = now() + make_interval(secs => ${backoff})
    WHERE id = ${job.id}`);
  return 'retry';
}

/** Claims and runs one job. Returns false when nothing was due. */
export async function runOnce() {
  const job = await claimNext();
  if (!job) return false;
  const handler = handlers.get(job.type);
  const log = logger.child({ jobId: job.id, jobType: job.type, attempt: job.attempts });
  try {
    if (!handler) throw new Error(`No handler registered for job type "${job.type}"`);
    await handler(job.payload, { log, attempt: job.attempts, maxAttempts: job.maxAttempts });
    await finish(job.id);
    log.debug('job done');
  } catch (err) {
    const outcome = await fail(job, err);
    log.warn({ err, outcome }, 'job failed');
  }
  return true;
}

/** Runs due jobs until none are left (tests and one-off scripts). */
export async function drain(limit = 1000) {
  let n = 0;
  while (n < limit && (await runOnce())) n++;
  return n;
}

let timer = null;
let stopped = true;

/** Polls for jobs in this process. Use RUN_WORKER=false to run workers separately. */
export function startWorker({ intervalMs = 1000 } = {}) {
  if (!stopped) return;
  stopped = false;
  const tick = async () => {
    if (stopped) return;
    try {
      while (!stopped && (await runOnce())) {
        /* keep going while work is due */
      }
    } catch (err) {
      logger.error({ err }, 'job worker error');
    }
    if (!stopped) timer = setTimeout(tick, intervalMs);
  };
  timer = setTimeout(tick, 0);
}

export function stopWorker() {
  stopped = true;
  if (timer) clearTimeout(timer);
}
