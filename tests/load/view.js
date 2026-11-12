// Load test: the document view endpoint (the heaviest read: it streams the PDF).
//
//   k6 run -e BASE_URL=https://staging.example.com -e API_KEY=ss_live_... -e DOC_ID=doc_... \
//          -e RATE=50 -e DURATION=5m tests/load/view.js
//
// Rate limits are per client IP, so one load generator trips them. Run this against staging with
// DISABLE_RATE_LIMITS=true (never production). See docs/LOAD-TESTING.md.
import { sleep } from 'k6';
import { mintTokens, pick, viewDocument, RATE, DURATION, thresholds } from './lib.js';

export const options = {
  scenarios: {
    view: {
      executor: 'ramping-arrival-rate',
      startRate: 1,
      timeUnit: '1s',
      preAllocatedVUs: Math.max(20, RATE),
      maxVUs: RATE * 10,
      stages: [
        { target: RATE, duration: '30s' }, // ramp up
        { target: RATE, duration: DURATION }, // hold
        { target: 0, duration: '15s' } // ramp down
      ]
    }
  },
  thresholds
};

export function setup() {
  return { tokens: mintTokens(200) };
}

export default function (data) {
  viewDocument(pick(data.tokens));
  sleep(0.1);
}
