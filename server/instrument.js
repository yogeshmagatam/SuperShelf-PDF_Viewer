// Initialises Sentry. Loaded before the app with `node --import ./instrument.js index.js`
// (see the "start" script and the Dockerfile) so Sentry can instrument Express, pg and
// outgoing HTTP calls. Does nothing when SENTRY_DSN is unset.
import * as Sentry from '@sentry/node';
import { config } from './config.js';

/** Strip anything secret from an event before it leaves the process. */
export function scrubEvent(event) {
  const req = event.request;
  if (req) {
    delete req.cookies;
    delete req.data; // request bodies can hold passwords, lead data and API keys
    if (req.headers) {
      for (const h of ['cookie', 'authorization', 'x-api-key', 'x-viewer-token']) delete req.headers[h];
    }
    if (typeof req.url === 'string') req.url = req.url.replace(/([?&](?:token|key|code)=)[^&#]+/gi, '$1[redacted]');
    if (typeof req.query_string === 'string') {
      req.query_string = req.query_string.replace(/((?:^|&)(?:token|key|code)=)[^&]+/gi, '$1[redacted]');
    }
  }
  return event;
}

if (config.sentry.dsn) {
  Sentry.init({
    dsn: config.sentry.dsn,
    environment: config.sentry.environment,
    release: config.release,
    tracesSampleRate: config.sentry.tracesSampleRate,
    traceLifecycle: 'static', // keeps beforeSendTransaction / ignoreTransactions in effect
    sendDefaultPii: false,
    beforeSend: scrubEvent,
    beforeSendTransaction: scrubEvent,
    // Health checks and metric scrapes would drown real traffic in the performance view.
    ignoreTransactions: ['GET /api/health', 'GET /metrics']
  });
}
