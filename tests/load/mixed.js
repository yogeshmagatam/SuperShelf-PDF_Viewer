// Load test: a realistic mix of readers. Each virtual reader opens a document, then sends a few
// telemetry batches as they read, like the real viewer. Use this for the capacity number you
// quote: "N concurrent readers on instance size X".
//
//   k6 run -e BASE_URL=... -e API_KEY=... -e DOC_ID=... -e READERS=100 -e DURATION=10m tests/load/mixed.js
//
// Run against staging with DISABLE_RATE_LIMITS=true, see docs/LOAD-TESTING.md.
import { sleep } from 'k6';
import { mintTokens, pick, viewDocument, sendAnalytics, DURATION, thresholds } from './lib.js';

const READERS = Number(__ENV.READERS || 50);

export const options = {
  scenarios: {
    readers: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { target: READERS, duration: '1m' },
        { target: READERS, duration: DURATION },
        { target: 0, duration: '30s' }
      ],
      gracefulRampDown: '30s'
    }
  },
  thresholds
};

export function setup() {
  return { tokens: mintTokens(200) };
}

export default function (data) {
  viewDocument(pick(data.tokens));
  // A reader spends a while on a document, sending a batch every few seconds.
  const batches = 3 + Math.floor(Math.random() * 4);
  for (let i = 0; i < batches; i++) {
    sleep(3 + Math.random() * 4);
    sendAnalytics(undefined, 3 + Math.floor(Math.random() * 5));
  }
}
