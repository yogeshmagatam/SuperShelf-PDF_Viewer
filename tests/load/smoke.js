// Smoke test: one virtual user for 30 seconds. Proves the scripts, the API key and the document id
// are right before you spend time on a real run. Also checks the rate limiter is on (or off).
//
//   k6 run -e BASE_URL=... -e API_KEY=... -e DOC_ID=... tests/load/smoke.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { BASE_URL, mintTokens, pick, viewDocument, sendAnalytics } from './lib.js';

export const options = {
  vus: 1,
  duration: '30s',
  thresholds: { checks: ['rate==1'], http_req_failed: ['rate==0'] }
};

export function setup() {
  const health = http.get(`${BASE_URL}/api/health`);
  check(health, {
    'health: ok': r => r.status === 200 && r.json('status') === 'ok',
    'health: database and storage ok': r => r.json('checks.database') === 'ok' && r.json('checks.storage') === 'ok'
  });
  return { tokens: mintTokens(5) };
}

export default function (data) {
  viewDocument(pick(data.tokens));
  sendAnalytics();
  sleep(1);
}
