// Load test: viewer telemetry ingestion (the highest-volume write: every reader sends batches).
//
//   k6 run -e BASE_URL=https://staging.example.com -e DOC_ID=doc_... -e RATE=200 -e DURATION=5m tests/load/analytics.js
//
// The endpoint is public (no token). Run against staging with DISABLE_RATE_LIMITS=true, see docs/LOAD-TESTING.md.
// Each request carries 5 events, so RATE=200 writes about 1,000 rows a second.
import { sendAnalytics, RATE, DURATION, thresholds } from './lib.js';

export const options = {
  scenarios: {
    analytics: {
      executor: 'ramping-arrival-rate',
      startRate: 5,
      timeUnit: '1s',
      preAllocatedVUs: Math.max(20, Math.ceil(RATE / 5)),
      maxVUs: RATE * 5,
      stages: [
        { target: RATE, duration: '30s' },
        { target: RATE, duration: DURATION },
        { target: 0, duration: '15s' }
      ]
    }
  },
  thresholds: {
    http_req_failed: thresholds.http_req_failed,
    checks: thresholds.checks,
    'http_req_duration{name:POST /analytics/event}': thresholds['http_req_duration{name:POST /analytics/event}']
  }
};

export default function () {
  sendAnalytics();
}
