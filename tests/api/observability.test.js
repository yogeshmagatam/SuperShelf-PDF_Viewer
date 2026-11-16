import { describe, it, expect } from 'vitest';
import app from '../../server/index.js';
import { call } from '../helpers/http.js';
import { scrubEvent } from '../../server/instrument.js';

describe('/api/health', () => {
  it('checks database and storage, reports latency and is never cached', async () => {
    const res = await call(app, 'GET', '/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.checks).toMatchObject({ database: 'ok', storage: 'ok' });
    expect(res.body.details.database.latencyMs).toBeGreaterThanOrEqual(0);
    expect(res.body.jobs).toEqual({ failed: expect.any(Number), stuck: expect.any(Number) });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('returns 503 when storage is down', async () => {
    const { storage } = await import('../../server/storage/index.js');
    const original = storage.healthy;
    storage.healthy = async () => {
      throw new Error('bucket unreachable');
    };
    try {
      const res = await call(app, 'GET', '/api/health');
      expect(res.status).toBe(503);
      expect(res.body.status).toBe('degraded');
      expect(res.body.checks.storage).toBe('error');
      expect(res.body.details.storage.error).toContain('bucket unreachable');
    } finally {
      storage.healthy = original;
    }
  });

  it('returns 503 instead of hanging when a dependency is slow', async () => {
    const { storage } = await import('../../server/storage/index.js');
    const original = storage.healthy;
    storage.healthy = () => new Promise(() => {});
    try {
      const started = Date.now();
      const res = await call(app, 'GET', '/api/health');
      expect(res.status).toBe(503);
      expect(res.body.details.storage.error).toContain('timed out');
      expect(Date.now() - started).toBeLessThan(10_000);
    } finally {
      storage.healthy = original;
    }
  }, 15_000);
});

describe('S3 storage error descriptions', () => {
  it('names the error code and HTTP status instead of a bare UnknownError', async () => {
    const { describeS3Error } = await import('../../server/storage/index.js');
    const bodyless = Object.assign(new Error('UnknownError'), {
      name: 'UnknownError',
      $metadata: { httpStatusCode: 403 }
    });
    expect(describeS3Error(bodyless)).toBe('UnknownError (HTTP 403)');
    const denied = Object.assign(new Error('The key is not valid'), {
      name: 'InvalidAccessKeyId',
      Code: 'InvalidAccessKeyId',
      $metadata: { httpStatusCode: 403 }
    });
    expect(describeS3Error(denied)).toBe('InvalidAccessKeyId (HTTP 403): The key is not valid');
    expect(describeS3Error(new Error('socket hang up'))).toBe('Error: socket hang up');
  });
});

describe('/api/health/live', () => {
  it('answers 200 without touching dependencies, even when storage is down', async () => {
    const { storage } = await import('../../server/storage/index.js');
    const original = storage.healthy;
    storage.healthy = async () => {
      throw new Error('bucket unreachable');
    };
    try {
      const res = await call(app, 'GET', '/api/health/live');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: 'ok' });
      expect(res.headers['cache-control']).toBe('no-store');
    } finally {
      storage.healthy = original;
    }
  });
});

describe('/metrics', () => {
  const token = process.env.METRICS_TOKEN;

  it('requires the bearer token', async () => {
    expect((await call(app, 'GET', '/metrics')).status).toBe(401);
    expect((await call(app, 'GET', '/metrics', { token: 'wrong-token' })).status).toBe(401);
  });

  it('exposes request, queue and runtime metrics', async () => {
    await call(app, 'GET', '/api/health');
    await call(app, 'GET', '/api/v1/does-not-exist');
    const res = await call(app, 'GET', '/metrics', { token });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/plain');
    expect(res.text).toMatch(/http_request_duration_seconds_count\{[^}]*route="\/api\/health"[^}]*status="200"/);
    // Unknown URLs share the pattern's label, so scanners cannot blow up metric cardinality.
    expect(res.text).toContain('route="/api/*"');
    expect(res.text).not.toContain('does-not-exist');
    expect(res.text).toContain('jobs_queue{status="failed"');
    expect(res.text).toContain('jobs_oldest_pending_age_seconds');
    expect(res.text).toContain('nodejs_eventloop_lag_seconds');
  });
});

describe('/runtime-config.js', () => {
  it('gives the browser its Sentry settings without secrets', async () => {
    const res = await call(app, 'GET', '/runtime-config.js');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('javascript');
    expect(res.text).toMatch(/^window\.__SUPERSHELF__ = \{/);
    expect(res.text).toContain('"sentryDsn":"https://public@o0.ingest.sentry.io/1"');
    expect(res.text).not.toContain(process.env.SUPERSHELF_SECRET_KEY);
    expect(res.text).not.toContain(process.env.METRICS_TOKEN);
  });
});

describe('Sentry event scrubbing', () => {
  it('removes cookies, auth headers, bodies and URL tokens', () => {
    const event = scrubEvent({
      request: {
        url: 'https://app.example.com/api/v1/documents/d1/view?token=SECRET&page=2',
        query_string: 'token=SECRET&page=2',
        cookies: { supershelf_session: 'abc' },
        data: { password: 'hunter2' },
        headers: { cookie: 'a=b', authorization: 'Bearer x', 'x-api-key': 'k', 'x-viewer-token': 't', accept: '*/*' }
      }
    });
    const json = JSON.stringify(event);
    expect(json).not.toContain('SECRET');
    expect(json).not.toContain('hunter2');
    expect(json).not.toContain('Bearer x');
    expect(event.request.url).toContain('page=2');
    expect(event.request.headers.accept).toBe('*/*');
  });
});
