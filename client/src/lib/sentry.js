import * as Sentry from '@sentry/react';

/** Removes viewer tokens and similar secrets from any URL Sentry is about to send. */
export function scrubUrl(url) {
  return typeof url === 'string' ? url.replace(/([?&#](?:token|key|code)=)[^&#]+/gi, '$1[redacted]') : url;
}

export function scrubEvent(event) {
  if (event.request?.url) event.request.url = scrubUrl(event.request.url);
  if (event.request) {
    delete event.request.cookies;
    delete event.request.data;
  }
  for (const b of event.breadcrumbs || []) {
    if (b.data?.url) b.data.url = scrubUrl(b.data.url);
    if (b.data?.to) b.data.to = scrubUrl(b.data.to);
    if (b.data?.from) b.data.from = scrubUrl(b.data.from);
  }
  return event;
}

/**
 * Starts Sentry from the settings the server injects at /runtime-config.js, so one build
 * serves every environment. Does nothing without a DSN. Session Replay is deliberately not
 * enabled: it would record the protected documents on screen.
 */
export function initSentry() {
  const cfg = typeof window !== 'undefined' ? window.__SUPERSHELF__ : undefined;
  if (!cfg?.sentryDsn) return false;
  Sentry.init({
    dsn: cfg.sentryDsn,
    environment: cfg.environment,
    release: cfg.release,
    sendDefaultPii: false,
    integrations: [Sentry.browserTracingIntegration()],
    tracesSampleRate: cfg.environment === 'production' ? 0.1 : 1,
    traceLifecycle: 'static',
    beforeSend: scrubEvent,
    beforeSendTransaction: scrubEvent,
    // Noise that is not ours: extensions and benign browser quirks.
    ignoreErrors: [
      'ResizeObserver loop limit exceeded',
      'ResizeObserver loop completed with undelivered notifications.'
    ],
    denyUrls: [/^chrome-extension:\/\//i, /^moz-extension:\/\//i]
  });
  return true;
}

export { Sentry };
