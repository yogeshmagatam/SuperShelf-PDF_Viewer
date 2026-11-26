import crypto from 'crypto';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { config } from '../config.js';

/** Structured JSON logger. Secrets are redacted before anything is written. */
export const logger = pino({
  level: config.logLevel,
  base: { service: 'supershelf-api', env: config.nodeEnv },
  redact: {
    paths: [
      'req.headers.cookie',
      'req.headers.authorization',
      'req.headers["x-api-key"]',
      'req.headers["x-viewer-token"]',
      'res.headers["set-cookie"]',
      '*.password',
      '*.passwordHash',
      '*.token',
      '*.credential'
    ],
    censor: '[redacted]'
  }
});

const REQUEST_ID_RE = /^[A-Za-z0-9._-]{8,100}$/;

/** Request logging with a request ID (reused from X-Request-Id when sane) echoed back to the client. */
export const httpLogger = pinoHttp({
  logger,
  genReqId(req, res) {
    const incoming = req.headers['x-request-id'];
    const id = typeof incoming === 'string' && REQUEST_ID_RE.test(incoming) ? incoming : crypto.randomUUID();
    res.setHeader('X-Request-Id', id);
    return id;
  },
  serializers: {
    req(req) {
      // Viewer tokens travel in the query string; never log them.
      const url = (req.url || '').replace(/([?&]token=)[^&]+/g, '$1[redacted]');
      return { id: req.id, method: req.method, url };
    }
  },
  customLogLevel(req, res, err) {
    if (err || res.statusCode >= 500) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'info';
  },
  // Probes and scrapes run every few seconds; they would drown out real traffic in the logs.
  autoLogging: { ignore: req => req.url === '/api/health' || req.url === '/api/health/live' || req.url === '/metrics' }
});
