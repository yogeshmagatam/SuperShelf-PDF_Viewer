// Shared helpers for the k6 load tests. k6 runs these in its own JavaScript runtime (not Node).
import http from 'k6/http';
import { check, fail } from 'k6';

export const BASE_URL = (__ENV.BASE_URL || 'http://localhost:4000').replace(/\/+$/, '');
export const DOC_ID = __ENV.DOC_ID || 'doc_sec_arch_2026';
export const API_KEY = __ENV.API_KEY || '';

/** Requests per second for the scenario. Override with RATE=... */
export const RATE = Number(__ENV.RATE || 20);
export const DURATION = __ENV.DURATION || '2m';

const json = { headers: { 'Content-Type': 'application/json' } };

/**
 * Creates a pool of viewing tokens through the public API, as a customer's backend would.
 * Called from setup(), so the load is on the view and analytics endpoints, not on this one.
 */
export function mintTokens(count = 200, docId = DOC_ID) {
  if (!API_KEY) {
    fail('Set API_KEY to an API key with the "tokens:create" scope (Dashboard, Developer & SDK, API keys).');
  }
  const tokens = [];
  for (let i = 0; i < count; i++) {
    const res = http.post(
      `${BASE_URL}/api/v1/tokens/generate`,
      JSON.stringify({ documentId: docId, expiresInSeconds: 3600, userEmail: `load${i}@example.com` }),
      { headers: { 'Content-Type': 'application/json', 'X-API-Key': API_KEY } }
    );
    if (res.status === 429)
      fail('Rate limited while minting tokens. Run staging with DISABLE_RATE_LIMITS=true for load tests.');
    if (!check(res, { 'token minted': r => r.status === 200 }))
      fail(`Could not mint a token: ${res.status} ${res.body}`);
    tokens.push(res.json('token'));
  }
  return tokens;
}

export function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/** GET /api/v1/documents/:id/view?token=... : streams the PDF after the access checks. */
export function viewDocument(token, docId = DOC_ID) {
  const res = http.get(`${BASE_URL}/api/v1/documents/${docId}/view?token=${encodeURIComponent(token)}`, {
    tags: { name: 'GET /documents/:id/view' }
  });
  check(res, {
    'view: 200': r => r.status === 200,
    'view: is a PDF': r => (r.headers['Content-Type'] || '').includes('application/pdf'),
    'view: has a body': r => r.body && r.body.length > 100
  });
  return res;
}

const EVENT_TYPES = ['page_view', 'page_change', 'search', 'session_start'];

function randomSession() {
  return `k6_${Math.random().toString(36).slice(2, 14)}`;
}

/** POST /api/v1/analytics/event with a batch like the viewer sends (a few events at once). */
export function sendAnalytics(docId = DOC_ID, batchSize = 5) {
  const sessionId = randomSession();
  const events = [];
  for (let i = 0; i < batchSize; i++) {
    events.push({
      documentId: docId,
      sessionId,
      type: EVENT_TYPES[i % EVENT_TYPES.length],
      page: 1 + (i % 10),
      duration: 5 + Math.floor(Math.random() * 60),
      device: 'Desktop',
      location: 'Load test'
    });
  }
  const res = http.post(`${BASE_URL}/api/v1/analytics/event`, JSON.stringify({ events }), {
    ...json,
    tags: { name: 'POST /analytics/event' }
  });
  check(res, {
    'analytics: 200': r => r.status === 200,
    'analytics: accepted all': r => r.status === 200 && r.json('accepted') === batchSize
  });
  return res;
}

/** The SLOs this launch is judged against. Failing a threshold fails the k6 run. */
export const thresholds = {
  // Fewer than 1% of requests may fail (a 429 from the rate limiter counts as a failure here).
  http_req_failed: ['rate<0.01'],
  checks: ['rate>0.99'],
  'http_req_duration{name:GET /documents/:id/view}': ['p(95)<1500', 'p(99)<3000'],
  'http_req_duration{name:POST /analytics/event}': ['p(95)<300', 'p(99)<800']
};
