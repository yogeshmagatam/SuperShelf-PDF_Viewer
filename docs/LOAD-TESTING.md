# Load testing

How to prove SuperShelf handles launch traffic, with [k6](https://k6.io/). The scripts are in `tests/load/`.

> **Status:** the scripts are written and syntax-checked, but **have not been run yet**: k6 was not available in the environment where they were written.
> Run the smoke test first, fix anything it shows, then do the real runs and record the numbers in the table at the end.

## What is tested, and the targets

| Script | Endpoint | What it simulates | Pass when |
| --- | --- | --- | --- |
| `smoke.js` | health, token, view, analytics | 1 user for 30 s | every check passes |
| `view.js` | `GET /api/v1/documents/:id/view?token=` | readers opening a document (streams the whole PDF) | p95 under **1.5 s**, p99 under 3 s, errors under 1% |
| `analytics.js` | `POST /api/v1/analytics/event` | the viewer's telemetry, 5 events per request | p95 under **300 ms**, p99 under 800 ms, errors under 1% |
| `mixed.js` | all of the above | N readers, each opens a document and sends a batch every few seconds | all of the above, at the reader count you plan for |

The targets are in `tests/load/lib.js` (`thresholds`); k6 exits non-zero if one is missed, so a CI job can use it.

**What "enough" means.** Take your expected peak readers per minute (for example a webinar sending a document to 2,000 people) and test at **3 times** that. A
reader makes about 1 view request and sends a telemetry batch every 3 to 7 seconds, so 100 readers at once is roughly 15 to 30 requests a second.

## Before you start

1. **Use staging, never production.** Load tests create data and consume capacity.
2. **Turn off rate limiting on staging for the test.** Limits are per client IP, and one load generator is one IP, so it would hit the 1,000 requests a minute API limit (and 300 a minute for analytics) in seconds. Set
   `DISABLE_RATE_LIMITS=true` in the staging environment, deploy, test, then **remove it and redeploy**. (The limiter itself is covered by unit tests.) Do not leave it on.
3. **Staging should be the same size as production** (instance size, database plan), or you will measure the wrong thing. If it is smaller, scale the results accordingly and say so.
4. Have **an API key with the `tokens:create` scope** (Dashboard, Developer & SDK) and a **document of realistic size** (the average PDF your customers upload; the default seeded document is small).
5. Install k6 ([installation](https://grafana.com/docs/k6/latest/set-up/install-k6/)), or use Docker: `docker run --rm -i grafana/k6 run - < tests/load/smoke.js`.
6. Tell whoever is on call, and watch the Grafana dashboard and Sentry during the run.

## Running it

```bash
export BASE_URL=https://app.staging.supershelf.example
export API_KEY=ss_live_xxxxxxxx           # tokens:create scope, staging organization
export DOC_ID=doc_xxxxxxxx                # a document of that organization

k6 run -e BASE_URL -e API_KEY -e DOC_ID tests/load/smoke.js                      # 1. does it work?
k6 run -e BASE_URL -e API_KEY -e DOC_ID -e RATE=20 -e DURATION=3m tests/load/view.js        # 2. view endpoint
k6 run -e BASE_URL -e DOC_ID -e RATE=100 -e DURATION=3m tests/load/analytics.js              # 3. analytics endpoint
k6 run -e BASE_URL -e API_KEY -e DOC_ID -e READERS=100 -e DURATION=10m tests/load/mixed.js   # 4. realistic mix
```

Then **step the load up** (`RATE` 20, 50, 100, 200 for the view test; 100, 300, 600 for analytics) until a threshold fails. The last level that passes
is your capacity for the staging size. To save results: `--summary-export=results/view-50.json`.

For longer tests, send the metrics to Grafana Cloud (`-o experimental-prometheus-rw`), so you can see the load next to the server's own dashboard.

## Reading the result

| You see | Probably | What to check |
| --- | --- | --- |
| `http_req_failed` high, many 429 | rate limiting is on | step 2 above |
| View p95 grows with the rate, CPU high | not enough CPU for streaming and checks | add an instance or a bigger one; look at event loop lag on the dashboard |
| View latency high, database latency normal | bandwidth or storage latency | the instance's network; R2 or S3 latency; PDF size |
| Analytics p95 high, database CPU high | inserts are the bottleneck | database plan, connection count (the pool is 10 per instance), indexes |
| Errors `ECONNREFUSED` or `too many clients` | database connections exhausted | pool size times instances against the database limit |
| Fine until a point, then everything times out | something is saturated | find the first graph that flattens (CPU, connections, memory) |

Known design points: documents stream **through the API** (see [ARCHITECTURE.md](ARCHITECTURE.md#7-where-it-will-grow), step 1), so view capacity is bounded by the instance's network
and CPU. Telemetry writes one row per event; at very high volume this is the first thing to batch or move.

## After a run

1. Save the k6 summary and a screenshot of the dashboard for the run.
2. Fix what failed and run again, with the same settings, to show the improvement.
3. Write the capacity numbers in the table below, and in [LAUNCH-CHECKLIST.md](LAUNCH-CHECKLIST.md#performance-and-reliability).
4. **Re-enable rate limiting** on staging.

| Date | Environment size | Script | Rate / readers | p95 | p99 | Errors | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | |
