import client from 'prom-client';
import { sql } from 'drizzle-orm';
import { db } from '../db/client.js';

/** Prometheus metrics for GET /metrics. One registry, created once per process. */
export const registry = new client.Registry();
registry.setDefaultLabels({ service: 'supershelf-api' });
client.collectDefaultMetrics({ register: registry }); // CPU, memory, event loop lag, GC

const httpDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [registry]
});

const inFlight = new client.Gauge({
  name: 'http_requests_in_flight',
  help: 'Requests currently being handled',
  registers: [registry]
});

export const jobsFailed = new client.Counter({
  name: 'jobs_failed_total',
  help: 'Background jobs that exhausted their retries',
  labelNames: ['type'],
  registers: [registry]
});

// Queue depth is read from the database at scrape time, so it is correct across instances.
new client.Gauge({
  name: 'jobs_queue',
  help: 'Background jobs by status',
  labelNames: ['status'],
  registers: [registry],
  async collect() {
    this.reset();
    const { rows } = await db.execute(sql`SELECT status, count(*)::int AS n FROM jobs GROUP BY status`);
    for (const status of ['pending', 'running', 'done', 'failed']) this.set({ status }, 0);
    for (const r of rows) this.set({ status: r.status }, r.n);
  }
});

new client.Gauge({
  name: 'jobs_oldest_pending_age_seconds',
  help: 'Age of the oldest job that is due but not yet started (0 when none)',
  registers: [registry],
  async collect() {
    const { rows } = await db.execute(sql`
      SELECT COALESCE(EXTRACT(EPOCH FROM now() - min(run_at)), 0)::float AS age
      FROM jobs WHERE status = 'pending' AND run_at <= now()`);
    this.set(Math.max(0, rows[0]?.age ?? 0));
  }
});

/** The matched route pattern, never the raw URL, so labels stay low-cardinality. */
function routeLabel(req) {
  if (req.route?.path) return `${req.baseUrl || ''}${req.route.path === '/' ? '' : req.route.path}` || '/';
  return 'unmatched';
}

export function metricsMiddleware(req, res, next) {
  if (req.path === '/metrics') return next();
  const end = httpDuration.startTimer();
  inFlight.inc();
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    inFlight.dec();
    end({ method: req.method, route: routeLabel(req), status: String(res.statusCode) });
  };
  res.on('finish', finish);
  res.on('close', finish);
  next();
}
